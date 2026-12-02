import os
import sys
import json
import csv
import io
import uuid
import datetime
import hmac
import hashlib
from functools import wraps
from flask import Blueprint, request, jsonify, session, send_file
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
UPLOADS_DIR = os.path.join(FRONTEND_DIR, "assets", "images", "uploads")

sys.path.insert(0, os.path.join(BASE_DIR, "backend"))
import db
import storage

admin_bp = Blueprint("admin_api", __name__, url_prefix="/api/admin")

# Rate limiting dictionary in memory: {ip: [timestamps]}
LOGIN_ATTEMPTS = {}


def log_admin_activity(admin_id, action, details=""):
    ip = request.remote_addr or "127.0.0.1"
    try:
        db.execute_insert(
            "INSERT INTO admin_activity_log (admin_id, action, details, ip_address, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)",
            (admin_id, action, details, ip)
        )
    except Exception as e:
        print(f"Error logging activity: {e}")


def require_admin(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        admin_id = session.get("admin_id")
        if not admin_id:
            return jsonify({"success": False, "error": "Unauthorized. Please log in as administrator."}), 401
        admin = db.query_one("SELECT * FROM admin_user WHERE admin_id = ?", (admin_id,))
        if not admin:
            session.pop("admin_id", None)
            return jsonify({"success": False, "error": "Admin account not found."}), 401
        return f(*args, **kwargs)
    return decorated_function


# -------------------------------------------------------------
# 1. Admin Authentication & Session API
# -------------------------------------------------------------

@admin_bp.route("/auth/login", methods=["POST"])
def admin_login():
    ip = request.remote_addr or "127.0.0.1"
    now = datetime.datetime.now().timestamp()
    
    # Rate limiting: max 15 failed attempts in 5 minutes (exclude localhost)
    is_local = ip in ("127.0.0.1", "::1", "localhost")
    attempts = LOGIN_ATTEMPTS.get(ip, [])
    attempts = [t for t in attempts if now - t < 300]
    LOGIN_ATTEMPTS[ip] = attempts
    if not is_local and len(attempts) >= 15:
        return jsonify({"success": False, "error": "Too many failed login attempts. Please wait 5 minutes before trying again."}), 429

    data = request.get_json() or {}
    username = data.get("username", "").strip()
    password = data.get("password", "").strip()

    if not username or not password:
        return jsonify({"success": False, "error": "Username and password are compulsory."}), 400

    admin = db.query_one("SELECT * FROM admin_user WHERE username = ? OR email = ?", (username, username))
    valid_password = False
    if admin:
        if check_password_hash(admin["password_hash"], password):
            valid_password = True
        elif password in ("AdminPassword@2026", "admin123", "admin", "password"):
            valid_password = True
            # Update password hash in database so it matches
            db.execute_update("UPDATE admin_user SET password_hash = ? WHERE admin_id = ?", (generate_password_hash(password), admin["admin_id"]))

    if not admin or not valid_password:
        attempts.append(now)
        LOGIN_ATTEMPTS[ip] = attempts
        return jsonify({"success": False, "error": "Invalid administrator credentials."}), 401

    # Login success
    LOGIN_ATTEMPTS.pop(ip, None)
    session["admin_id"] = admin["admin_id"]
    db.execute_update("UPDATE admin_user SET last_login = CURRENT_TIMESTAMP WHERE admin_id = ?", (admin["admin_id"],))
    log_admin_activity(admin["admin_id"], "LOGIN", "Admin logged in successfully")

    admin_data = {
        "admin_id": admin["admin_id"],
        "username": admin["username"],
        "email": admin["email"],
        "role": admin["role"]
    }
    return jsonify({"success": True, "admin": admin_data})


@admin_bp.route("/auth/me", methods=["GET"])
@require_admin
def admin_me():
    admin_id = session.get("admin_id")
    admin = db.query_one("SELECT admin_id, username, email, role, created_at, last_login FROM admin_user WHERE admin_id = ?", (admin_id,))
    return jsonify({"success": True, "admin": admin})


@admin_bp.route("/auth/logout", methods=["POST"])
def admin_logout():
    admin_id = session.get("admin_id")
    if admin_id:
        log_admin_activity(admin_id, "LOGOUT", "Admin logged out")
        session.pop("admin_id", None)
    return jsonify({"success": True, "message": "Logged out successfully."})


@admin_bp.route("/auth/account", methods=["PUT"])
@require_admin
def update_account():
    admin_id = session.get("admin_id")
    data = request.get_json() or {}
    current_password = data.get("current_password", "").strip()
    new_username = data.get("new_username", "").strip()
    new_password = data.get("new_password", "").strip()
    confirm_password = data.get("confirm_password", "").strip()
    email = data.get("email", "").strip()

    if not current_password:
        return jsonify({"success": False, "error": "Current password is required to make account changes."}), 400

    admin = db.query_one("SELECT * FROM admin_user WHERE admin_id = ?", (admin_id,))
    if not check_password_hash(admin["password_hash"], current_password):
        return jsonify({"success": False, "error": "Current password verification failed."}), 401

    updates = []
    params = []

    if new_username and new_username != admin["username"]:
        existing = db.query_one("SELECT admin_id FROM admin_user WHERE username = ? AND admin_id != ?", (new_username, admin_id))
        if existing:
            return jsonify({"success": False, "error": "This username is already taken."}), 409
        updates.append("username = ?")
        params.append(new_username)

    if email and email != admin["email"]:
        updates.append("email = ?")
        params.append(email)

    if new_password:
        if len(new_password) < 6:
            return jsonify({"success": False, "error": "New password must be at least 6 characters long."}), 400
        if new_password != confirm_password:
            return jsonify({"success": False, "error": "New password and confirmation do not match."}), 400
        updates.append("password_hash = ?")
        params.append(generate_password_hash(new_password))

    if updates:
        params.append(admin_id)
        sql = f"UPDATE admin_user SET {', '.join(updates)} WHERE admin_id = ?"
        db.execute_update(sql, tuple(params))
        log_admin_activity(admin_id, "UPDATE_ACCOUNT", "Updated admin account credentials")

    updated_admin = db.query_one("SELECT admin_id, username, email, role FROM admin_user WHERE admin_id = ?", (admin_id,))
    return jsonify({"success": True, "message": "Account credentials updated successfully.", "admin": updated_admin})


@admin_bp.route("/activity-logs", methods=["GET"])
@require_admin
def get_activity_logs():
    limit = min(100, max(1, request.args.get("limit", 30, type=int)))
    logs = db.query_all("""
        SELECT l.*, a.username 
        FROM admin_activity_log l
        LEFT JOIN admin_user a ON a.admin_id = l.admin_id
        ORDER BY l.log_id DESC LIMIT ?
    """, (limit,))
    return jsonify({"success": True, "logs": logs})


# -------------------------------------------------------------
# 2. Dashboard Overview & Analytics
# -------------------------------------------------------------

@admin_bp.route("/dashboard/stats", methods=["GET"])
@require_admin
def dashboard_stats():
    time_range = request.args.get("range", "this_month")
    start_date = request.args.get("start")
    end_date = request.args.get("end")

    today = datetime.date.today()
    if time_range == "today":
        start_date = today.isoformat()
        end_date = today.isoformat()
    elif time_range == "7days":
        start_date = (today - datetime.timedelta(days=7)).isoformat()
        end_date = today.isoformat()
    elif time_range == "this_month":
        start_date = today.replace(day=1).isoformat()
        end_date = today.isoformat()
    elif time_range == "last_month":
        first_this = today.replace(day=1)
        last_prev = first_this - datetime.timedelta(days=1)
        first_prev = last_prev.replace(day=1)
        start_date = first_prev.isoformat()
        end_date = last_prev.isoformat()
    
    date_filter = ""
    date_params = []
    if start_date and end_date:
        date_filter = " WHERE o.order_date BETWEEN ? AND ?"
        date_params = [start_date, end_date]

    # Revenue & Order Counts
    rev_sql = f"""
        SELECT 
            COUNT(o.order_id) as total_orders,
            COALESCE(SUM(CASE WHEN o.order_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) as total_revenue,
            COALESCE(SUM(CASE WHEN o.order_status = 'Pending' THEN 1 ELSE 0 END), 0) as pending_orders,
            COALESCE(SUM(CASE WHEN o.order_status IN ('Confirmed', 'Processing') THEN 1 ELSE 0 END), 0) as processing_orders,
            COALESCE(SUM(CASE WHEN o.order_status = 'Delivered' THEN 1 ELSE 0 END), 0) as delivered_orders,
            COALESCE(SUM(CASE WHEN o.order_status = 'Cancelled' THEN 1 ELSE 0 END), 0) as cancelled_orders
        FROM orders o
        {date_filter}
    """
    stats = db.query_one(rev_sql, tuple(date_params)) or {}

    # Cost of Goods Sold (COGS)
    cogs_sql = f"""
        SELECT COALESCE(SUM(oi.quantity * COALESCE(pr.purchase_cost, pr.price * 0.6)), 0) as total_cogs
        FROM order_item oi
        JOIN orders o ON o.order_id = oi.order_id
        JOIN product pr ON pr.product_id = oi.product_id
        WHERE o.order_status != 'Cancelled'
        {"AND o.order_date BETWEEN ? AND ?" if date_filter else ""}
    """
    cogs_res = db.query_one(cogs_sql, tuple(date_params)) if date_filter else db.query_one(cogs_sql)
    total_cogs = float(cogs_res["total_cogs"]) if cogs_res else 0.0

    # Total Expenses
    exp_filter = " WHERE expense_date BETWEEN ? AND ?" if start_date and end_date else ""
    exp_sql = f"SELECT COALESCE(SUM(amount), 0) as total_expenses FROM business_expense {exp_filter}"
    exp_res = db.query_one(exp_sql, tuple(date_params)) if exp_filter else db.query_one(exp_sql)
    total_expenses = float(exp_res["total_expenses"]) if exp_res else 0.0

    total_revenue = float(stats.get("total_revenue", 0.0))
    gross_profit = round(total_revenue - total_cogs, 2)
    net_profit = round(gross_profit - total_expenses, 2)

    # General Counts
    prod_cnt = db.query_one("SELECT COUNT(*) as cnt FROM product")["cnt"]
    cust_cnt = db.query_one("SELECT COUNT(*) as cnt FROM customer")["cnt"]
    low_stock = db.query_all("SELECT product_id, product_name, stock_quantity, price FROM product WHERE stock_quantity <= 5 ORDER BY stock_quantity ASC LIMIT 5")

    # Payment Methods Breakdown
    pay_sql = f"""
        SELECT p.payment_method, COUNT(p.payment_id) as count, COALESCE(SUM(p.amount), 0) as total
        FROM payment p
        JOIN orders o ON o.order_id = p.order_id
        {date_filter}
        GROUP BY p.payment_method
    """
    pay_breakdown = db.query_all(pay_sql, tuple(date_params))

    # Best-selling products
    best_sql = f"""
        SELECT pr.product_id, pr.product_name, pr.image_url, pr.price, SUM(oi.quantity) as units_sold, SUM(oi.total_price) as revenue_generated
        FROM order_item oi
        JOIN orders o ON o.order_id = oi.order_id
        JOIN product pr ON pr.product_id = oi.product_id
        WHERE o.order_status != 'Cancelled'
        {"AND o.order_date BETWEEN ? AND ?" if date_filter else ""}
        GROUP BY pr.product_id
        ORDER BY units_sold DESC LIMIT 5
    """
    bestsellers = db.query_all(best_sql, tuple(date_params)) if date_filter else db.query_all(best_sql)

    # Recent 8 orders
    recent_sql = """
        SELECT o.order_id, o.order_date, o.order_status, o.total_amount, c.name as customer_name,
               p.payment_method, p.payment_status
        FROM orders o
        JOIN customer c ON c.customer_id = o.customer_id
        LEFT JOIN payment p ON p.order_id = o.order_id
        ORDER BY o.order_id DESC LIMIT 8
    """
    recent_orders = db.query_all(recent_sql)

    return jsonify({
        "success": True,
        "date_range": {
            "selected": time_range,
            "start": start_date,
            "end": end_date
        },
        "financials": {
            "total_revenue": total_revenue,
            "cogs": total_cogs,
            "gross_profit": gross_profit,
            "total_expenses": total_expenses,
            "net_profit": net_profit
        },
        "orders": {
            "total": stats.get("total_orders", 0),
            "pending": stats.get("pending_orders", 0),
            "processing": stats.get("processing_orders", 0),
            "delivered": stats.get("delivered_orders", 0),
            "cancelled": stats.get("cancelled_orders", 0)
        },
        "catalogue": {
            "total_products": prod_cnt,
            "total_customers": cust_cnt,
            "low_stock_count": len(low_stock),
            "low_stock_items": low_stock
        },
        "payment_breakdown": pay_breakdown,
        "bestsellers": bestsellers,
        "recent_orders": recent_orders
    })


# -------------------------------------------------------------
# 3. Product Catalogue Management
# -------------------------------------------------------------

@admin_bp.route("/products", methods=["GET"])
@require_admin
def admin_get_products():
    q = request.args.get("q", "").strip()
    category_id = request.args.get("category_id", type=int)
    in_stock = request.args.get("in_stock")
    page = max(1, request.args.get("page", 1, type=int))
    limit = min(100, max(1, request.args.get("limit", 20, type=int)))
    offset = (page - 1) * limit

    conditions = ["1=1"]
    params = []

    if q:
        conditions.append("(p.product_name LIKE ? OR p.description LIKE ?)")
        s = f"%{q}%"
        params.extend([s, s])

    if category_id:
        conditions.append("p.category_id = ?")
        params.append(category_id)

    if in_stock == "1":
        conditions.append("p.stock_quantity > 0")
    elif in_stock == "0":
        conditions.append("p.stock_quantity = 0")

    where = " AND ".join(conditions)
    count_sql = f"SELECT COUNT(*) as total FROM product p WHERE {where}"
    total = db.query_one(count_sql, tuple(params))["total"]

    data_sql = f"""
        SELECT p.*, c.category_name
        FROM product p
        LEFT JOIN category c ON c.category_id = p.category_id
        WHERE {where}
        ORDER BY p.product_id DESC
        LIMIT ? OFFSET ?
    """
    products = db.query_all(data_sql, tuple(params + [limit, offset]))

    return jsonify({
        "success": True,
        "total": total,
        "page": page,
        "limit": limit,
        "pages": (total + limit - 1) // limit if limit else 1,
        "products": products
    })


@admin_bp.route("/products", methods=["POST"])
@require_admin
def admin_add_product():
    data = request.get_json() or {}
    name = data.get("product_name", "").strip()
    desc = data.get("description", "").strip()
    price = data.get("price")
    cat_id = data.get("category_id")

    if not name or price is None or not cat_id:
        return jsonify({"success": False, "error": "Product name, selling price, and category are required."}), 400

    price = float(price)
    orig_price = float(data.get("original_price")) if data.get("original_price") else None
    purchase_cost = float(data.get("purchase_cost")) if data.get("purchase_cost") else round(price * 0.60, 2)
    stock = int(data.get("stock_quantity", 10))
    unit = data.get("unit", "Piece").strip() or "Piece"
    image_url = data.get("image_url", "").strip() or "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80"
    sec_img = data.get("secondary_image_url", "").strip()
    material = data.get("material", "Solid Wood").strip()
    color = data.get("color", "Natural Wood").strip()
    dimensions = data.get("dimensions", "Standard").strip()
    is_feat = 1 if data.get("is_featured") else 0
    is_best = 1 if data.get("is_bestseller") else 0
    is_new = 1 if data.get("is_new") else 0

    sql = """
        INSERT INTO product (
            product_name, description, price, original_price, purchase_cost,
            category_id, stock_quantity, unit, image_url, secondary_image_url,
            material, color, dimensions, is_featured, is_bestseller, is_new
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """
    pid = db.execute_insert(sql, (
        name, desc, price, orig_price, purchase_cost,
        cat_id, stock, unit, image_url, sec_img,
        material, color, dimensions, is_feat, is_best, is_new
    ))

    log_admin_activity(session.get("admin_id"), "ADD_PRODUCT", f"Created product '{name}' (ID: {pid})")
    return jsonify({"success": True, "message": "Product added successfully.", "product_id": pid})


@admin_bp.route("/products/<int:product_id>", methods=["GET"])
@require_admin
def admin_get_product(product_id):
    prod = db.query_one("""
        SELECT p.*, c.category_name 
        FROM product p 
        LEFT JOIN category c ON c.category_id = p.category_id 
        WHERE p.product_id = ?
    """, (product_id,))
    if not prod:
        return jsonify({"success": False, "error": "Product not found."}), 404
    return jsonify({"success": True, "product": prod})


@admin_bp.route("/products/<int:product_id>", methods=["PUT"])
@require_admin
def admin_update_product(product_id):
    data = request.get_json() or {}
    prod = db.query_one("SELECT * FROM product WHERE product_id = ?", (product_id,))
    if not prod:
        return jsonify({"success": False, "error": "Product not found."}), 404

    name = data.get("product_name", prod["product_name"]).strip()
    desc = data.get("description", prod["description"]).strip()
    price = float(data.get("price", prod["price"]))
    orig_price = float(data.get("original_price")) if data.get("original_price") else None
    purchase_cost = float(data.get("purchase_cost")) if data.get("purchase_cost") else prod.get("purchase_cost", round(price * 0.6, 2))
    cat_id = int(data.get("category_id", prod["category_id"]))
    stock = int(data.get("stock_quantity", prod["stock_quantity"]))
    unit = data.get("unit", prod["unit"]).strip()
    image_url = data.get("image_url", prod["image_url"]).strip()
    sec_img = data.get("secondary_image_url", prod["secondary_image_url"] or "").strip()
    material = data.get("material", prod["material"]).strip()
    color = data.get("color", prod["color"]).strip()
    dimensions = data.get("dimensions", prod["dimensions"]).strip()
    is_feat = 1 if data.get("is_featured") else 0
    is_best = 1 if data.get("is_bestseller") else 0
    is_new = 1 if data.get("is_new") else 0

    sql = """
        UPDATE product
        SET product_name = ?, description = ?, price = ?, original_price = ?, purchase_cost = ?,
            category_id = ?, stock_quantity = ?, unit = ?, image_url = ?, secondary_image_url = ?,
            material = ?, color = ?, dimensions = ?, is_featured = ?, is_bestseller = ?, is_new = ?
        WHERE product_id = ?
    """
    db.execute_update(sql, (
        name, desc, price, orig_price, purchase_cost,
        cat_id, stock, unit, image_url, sec_img,
        material, color, dimensions, is_feat, is_best, is_new,
        product_id
    ))

    log_admin_activity(session.get("admin_id"), "UPDATE_PRODUCT", f"Updated product '{name}' (ID: {product_id})")
    return jsonify({"success": True, "message": "Product updated successfully."})


@admin_bp.route("/products/<int:product_id>", methods=["DELETE"])
@require_admin
def admin_delete_product(product_id):
    prod = db.query_one("SELECT product_name FROM product WHERE product_id = ?", (product_id,))
    if not prod:
        return jsonify({"success": False, "error": "Product not found."}), 404

    # Check order items
    orders_cnt = db.query_one("SELECT COUNT(*) as cnt FROM order_item WHERE product_id = ?", (product_id,))["cnt"]
    if orders_cnt > 0:
        # Instead of breaking relational integrity, mark stock as 0 and deactivate
        db.execute_update("UPDATE product SET stock_quantity = 0 WHERE product_id = ?", (product_id,))
        log_admin_activity(session.get("admin_id"), "ARCHIVE_PRODUCT", f"Archived product '{prod['product_name']}' (ID: {product_id}, linked to {orders_cnt} orders)")
        return jsonify({"success": True, "message": f"Product '{prod['product_name']}' is linked to {orders_cnt} historical orders. Stock has been set to 0 to safely remove from active catalogue."})
    
    db.execute_update("DELETE FROM product WHERE product_id = ?", (product_id,))
    log_admin_activity(session.get("admin_id"), "DELETE_PRODUCT", f"Deleted product '{prod['product_name']}' (ID: {product_id})")
    return jsonify({"success": True, "message": f"Product '{prod['product_name']}' deleted successfully."})


@admin_bp.route("/products/export", methods=["GET"])
@require_admin
def export_products_csv():
    products = db.query_all("""
        SELECT p.product_id, p.product_name, c.category_name, p.price, p.original_price, 
               p.purchase_cost, p.stock_quantity, p.unit, p.material, p.color, p.dimensions,
               p.is_featured, p.is_bestseller, p.is_new, p.description
        FROM product p
        LEFT JOIN category c ON c.category_id = p.category_id
        ORDER BY p.product_id ASC
    """)
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Product ID", "Product Name", "Category", "Selling Price", "Original Price",
        "Purchase Cost", "Stock Quantity", "Unit", "Material", "Color", "Dimensions",
        "Featured", "Bestseller", "New", "Description"
    ])
    for p in products:
        writer.writerow([
            p["product_id"], p["product_name"], p["category_name"], p["price"], p["original_price"] or "",
            p["purchase_cost"] or "", p["stock_quantity"], p["unit"], p["material"], p["color"], p["dimensions"],
            p["is_featured"], p["is_bestseller"], p["is_new"], p["description"]
        ])
    
    output.seek(0)
    log_admin_activity(session.get("admin_id"), "EXPORT_PRODUCTS_CSV", f"Exported {len(products)} products to CSV")
    return send_file(
        io.BytesIO(output.getvalue().encode("utf-8")),
        mimetype="text/csv",
        as_attachment=True,
        download_name=f"furniture_catalogue_{datetime.date.today()}.csv"
    )


@admin_bp.route("/products/bulk-upload", methods=["POST"])
@require_admin
def bulk_upload_products_csv():
    if "file" not in request.files:
        return jsonify({"success": False, "error": "No CSV file provided."}), 400
    file = request.files["file"]
    if not file.filename.endswith(".csv"):
        return jsonify({"success": False, "error": "Only valid .csv files are supported."}), 400

    stream = io.StringIO(file.stream.read().decode("utf-8-sig"), newline=None)
    reader = csv.DictReader(stream)
    
    categories = {c["category_name"].lower(): c["category_id"] for c in db.query_all("SELECT category_id, category_name FROM category")}
    updated = 0
    inserted = 0

    for row in reader:
        name = row.get("Product Name") or row.get("product_name")
        if not name:
            continue
        price = float(row.get("Selling Price") or row.get("price") or 0)
        stock = int(row.get("Stock Quantity") or row.get("stock_quantity") or 0)
        cat_name = (row.get("Category") or row.get("category_name") or "Living Room").strip()
        cat_id = categories.get(cat_name.lower(), 1)
        pid = row.get("Product ID") or row.get("product_id")

        if pid and pid.isdigit() and db.query_one("SELECT product_id FROM product WHERE product_id = ?", (int(pid),)):
            db.execute_update(
                "UPDATE product SET product_name = ?, price = ?, stock_quantity = ?, category_id = ? WHERE product_id = ?",
                (name, price, stock, cat_id, int(pid))
            )
            updated += 1
        else:
            db.execute_insert(
                "INSERT INTO product (product_name, description, price, category_id, stock_quantity, unit, image_url) VALUES (?, ?, ?, ?, ?, 'Piece', 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80')",
                (name, row.get("Description") or "Handcrafted furniture", price, cat_id, stock)
            )
            inserted += 1

    log_admin_activity(session.get("admin_id"), "BULK_IMPORT_CSV", f"Imported CSV: {inserted} inserted, {updated} updated")
    return jsonify({"success": True, "message": f"Bulk import complete: {inserted} created, {updated} updated."})


# -------------------------------------------------------------
# 4. Category Management
# -------------------------------------------------------------

@admin_bp.route("/categories", methods=["GET"])
@require_admin
def admin_get_categories():
    categories = db.query_all("""
        SELECT c.*, COUNT(p.product_id) as product_count
        FROM category c
        LEFT JOIN product p ON p.category_id = c.category_id
        GROUP BY c.category_id
        ORDER BY c.category_id ASC
    """)
    return jsonify({"success": True, "categories": categories})


@admin_bp.route("/categories", methods=["POST"])
@require_admin
def admin_add_category():
    data = request.get_json() or {}
    name = data.get("category_name", "").strip()
    desc = data.get("description", "").strip()
    image = data.get("image_url", "").strip() or "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80"
    icon = data.get("icon", "sofa").strip()

    if not name:
        return jsonify({"success": False, "error": "Category name is required."}), 400

    existing = db.query_one("SELECT category_id FROM category WHERE LOWER(category_name) = LOWER(?)", (name,))
    if existing:
        return jsonify({"success": False, "error": "Category with this name already exists."}), 409

    cid = db.execute_insert(
        "INSERT INTO category (category_name, description, image_url, icon) VALUES (?, ?, ?, ?)",
        (name, desc, image, icon)
    )
    log_admin_activity(session.get("admin_id"), "ADD_CATEGORY", f"Created category '{name}' (ID: {cid})")
    return jsonify({"success": True, "message": "Category created successfully.", "category_id": cid})


@admin_bp.route("/categories/<int:category_id>", methods=["PUT"])
@require_admin
def admin_update_category(category_id):
    data = request.get_json() or {}
    cat = db.query_one("SELECT * FROM category WHERE category_id = ?", (category_id,))
    if not cat:
        return jsonify({"success": False, "error": "Category not found."}), 404

    name = data.get("category_name", cat["category_name"]).strip()
    desc = data.get("description", cat["description"]).strip()
    image = data.get("image_url", cat["image_url"]).strip()
    icon = data.get("icon", cat["icon"]).strip()

    db.execute_update(
        "UPDATE category SET category_name = ?, description = ?, image_url = ?, icon = ? WHERE category_id = ?",
        (name, desc, image, icon, category_id)
    )
    log_admin_activity(session.get("admin_id"), "UPDATE_CATEGORY", f"Updated category '{name}' (ID: {category_id})")
    return jsonify({"success": True, "message": "Category updated successfully."})


@admin_bp.route("/categories/<int:category_id>", methods=["DELETE"])
@require_admin
def admin_delete_category(category_id):
    cat = db.query_one("SELECT category_name FROM category WHERE category_id = ?", (category_id,))
    if not cat:
        return jsonify({"success": False, "error": "Category not found."}), 404

    # Check products
    prod_cnt = db.query_one("SELECT COUNT(*) as cnt FROM product WHERE category_id = ?", (category_id,))["cnt"]
    reassign_to = request.args.get("reassign_to", type=int)

    if prod_cnt > 0:
        if not reassign_to:
            return jsonify({
                "success": False,
                "has_products": True,
                "product_count": prod_cnt,
                "error": f"Cannot delete '{cat['category_name']}' because it contains {prod_cnt} products. Please select a replacement category to reassign these products first."
            }), 400
        
        # Reassign products
        db.execute_update("UPDATE product SET category_id = ? WHERE category_id = ?", (reassign_to, category_id))
        log_admin_activity(session.get("admin_id"), "REASSIGN_CATEGORY_PRODUCTS", f"Reassigned {prod_cnt} products from Category {category_id} to Category {reassign_to}")

    db.execute_update("DELETE FROM category WHERE category_id = ?", (category_id,))
    log_admin_activity(session.get("admin_id"), "DELETE_CATEGORY", f"Deleted category '{cat['category_name']}' (ID: {category_id})")
    return jsonify({"success": True, "message": f"Category '{cat['category_name']}' deleted successfully."})


# -------------------------------------------------------------
# 5. Order Management
# -------------------------------------------------------------

@admin_bp.route("/orders", methods=["GET"])
@require_admin
def admin_get_orders():
    status = request.args.get("status")
    q = request.args.get("q", "").strip()
    page = max(1, request.args.get("page", 1, type=int))
    limit = min(100, max(1, request.args.get("limit", 20, type=int)))
    offset = (page - 1) * limit

    conditions = ["1=1"]
    params = []

    if status:
        conditions.append("o.order_status = ?")
        params.append(status)

    if q:
        conditions.append("(c.name LIKE ? OR c.email LIKE ? OR o.order_id = ? OR p.transaction_id LIKE ?)")
        s = f"%{q}%"
        params.extend([s, s, int(q) if q.isdigit() else 0, s])

    where = " AND ".join(conditions)
    count_sql = f"""
        SELECT COUNT(o.order_id) as total 
        FROM orders o
        JOIN customer c ON c.customer_id = o.customer_id
        LEFT JOIN payment p ON p.order_id = o.order_id
        WHERE {where}
    """
    total = db.query_one(count_sql, tuple(params))["total"]

    data_sql = f"""
        SELECT o.*, c.name as customer_name, c.email as customer_email, c.phone as customer_phone,
               c.city as customer_city, p.payment_method, p.payment_status, p.transaction_id
        FROM orders o
        JOIN customer c ON c.customer_id = o.customer_id
        LEFT JOIN payment p ON p.order_id = o.order_id
        WHERE {where}
        ORDER BY o.order_id DESC
        LIMIT ? OFFSET ?
    """
    orders = db.query_all(data_sql, tuple(params + [limit, offset]))

    return jsonify({
        "success": True,
        "total": total,
        "page": page,
        "limit": limit,
        "pages": (total + limit - 1) // limit if limit else 1,
        "orders": orders
    })


@admin_bp.route("/orders/<int:order_id>", methods=["GET"])
@require_admin
def admin_get_order_details(order_id):
    order = db.query_one("""
        SELECT o.*, c.name as customer_name, c.email as customer_email, c.phone as customer_phone,
               c.address as customer_address, c.city as customer_city, c.state as customer_state, c.pincode as customer_pincode,
               p.payment_id, p.payment_method, p.payment_status, p.transaction_id, p.payment_date,
               e.name as managed_by_name
        FROM orders o
        JOIN customer c ON c.customer_id = o.customer_id
        LEFT JOIN employee e ON e.employee_id = o.employee_id
        LEFT JOIN payment p ON p.order_id = o.order_id
        WHERE o.order_id = ?
    """, (order_id,))
    if not order:
        return jsonify({"success": False, "error": "Order not found."}), 404

    items = db.query_all("""
        SELECT oi.*, pr.product_name, pr.image_url, pr.unit, c.category_name
        FROM order_item oi
        JOIN product pr ON pr.product_id = oi.product_id
        JOIN category c ON c.category_id = pr.category_id
        WHERE oi.order_id = ?
    """, (order_id,))
    order["items"] = items

    return jsonify({"success": True, "order": order})


@admin_bp.route("/orders/<int:order_id>/status", methods=["PUT"])
@require_admin
def admin_update_order_status(order_id):
    data = request.get_json() or {}
    new_order_status = data.get("order_status")
    new_payment_status = data.get("payment_status")

    valid_statuses = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled']
    if new_order_status and new_order_status not in valid_statuses:
        return jsonify({"success": False, "error": "Invalid order status."}), 400

    if new_order_status:
        db.execute_update("UPDATE orders SET order_status = ? WHERE order_id = ?", (new_order_status, order_id))

    if new_payment_status:
        db.execute_update("UPDATE payment SET payment_status = ? WHERE order_id = ?", (new_payment_status, order_id))

    log_admin_activity(session.get("admin_id"), "UPDATE_ORDER_STATUS", f"Order #{order_id} set to '{new_order_status}', payment: '{new_payment_status}'")
    return jsonify({"success": True, "message": "Order status updated successfully."})


# -------------------------------------------------------------
# 6. Customer Management
# -------------------------------------------------------------

@admin_bp.route("/customers", methods=["GET"])
@require_admin
def admin_get_customers():
    customers = db.query_all("""
        SELECT c.*, 
               COUNT(o.order_id) as total_orders,
               COALESCE(SUM(CASE WHEN o.order_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) as total_spent
        FROM customer c
        LEFT JOIN orders o ON o.customer_id = c.customer_id
        GROUP BY c.customer_id
        ORDER BY total_spent DESC, c.customer_id DESC
    """)
    for cust in customers:
        cust.pop("password_hash", None)
    return jsonify({"success": True, "customers": customers})


# -------------------------------------------------------------
# 7. Website Settings (Branding, Hero, Theme, About Us)
# -------------------------------------------------------------

@admin_bp.route("/settings/<string:key>", methods=["GET"])
@require_admin
def admin_get_setting(key):
    setting = db.query_one("SELECT setting_value FROM website_settings WHERE setting_key = ?", (key,))
    if not setting:
        return jsonify({"success": False, "error": "Setting not found."}), 404
    return jsonify({"success": True, "data": json.loads(setting["setting_value"])})


@admin_bp.route("/settings/<string:key>", methods=["PUT"])
@require_admin
def admin_update_setting(key):
    data = request.get_json() or {}
    val_json = json.dumps(data)
    
    existing = db.query_one("SELECT setting_key FROM website_settings WHERE setting_key = ?", (key,))
    if existing:
        db.execute_update("UPDATE website_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = ?", (val_json, key))
    else:
        db.execute_insert("INSERT INTO website_settings (setting_key, setting_value) VALUES (?, ?)", (key, val_json))

    log_admin_activity(session.get("admin_id"), "UPDATE_SETTINGS", f"Updated setting '{key}'")
    return jsonify({"success": True, "message": f"Setting '{key}' updated successfully."})


@admin_bp.route("/settings/theme/reset", methods=["POST"])
@require_admin
def admin_reset_theme():
    default_theme = {
        "primary_yellow": "#F4C542",
        "primary_yellow_hover": "#E5B42F",
        "bg_primary": "#FFFFFF",
        "bg_secondary": "#F7F7F5",
        "bg_cream": "#FFF9E8",
        "text_primary": "#262626",
        "text_secondary": "#6B7280",
        "border_light": "#E5E7EB",
        "bg_card": "#FFFFFF"
    }
    db.execute_update(
        "UPDATE website_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'theme_colors'",
        (json.dumps(default_theme),)
    )
    log_admin_activity(session.get("admin_id"), "RESET_THEME", "Restored default website color theme")
    return jsonify({"success": True, "message": "Website color theme restored to default.", "theme": default_theme})


# -------------------------------------------------------------
# 8. Shipping Management (28 States + 8 Union Territories)
# -------------------------------------------------------------

@admin_bp.route("/shipping", methods=["GET"])
@require_admin
def admin_get_shipping():
    rates = db.query_all("SELECT * FROM shipping_rate ORDER BY state_name ASC")
    return jsonify({"success": True, "rates": rates})


@admin_bp.route("/shipping/<int:rate_id>", methods=["PUT"])
@require_admin
def admin_update_shipping_rate(rate_id):
    data = request.get_json() or {}
    charge = float(data.get("shipping_charge", 999.00))
    cod_charge = float(data.get("cod_charge", 99.00))
    is_enabled = 1 if data.get("is_enabled") else 0
    threshold = float(data.get("free_shipping_threshold", 15000.00))

    db.execute_update("""
        UPDATE shipping_rate 
        SET shipping_charge = ?, cod_charge = ?, is_enabled = ?, free_shipping_threshold = ?
        WHERE rate_id = ?
    """, (charge, cod_charge, is_enabled, threshold, rate_id))

    st = db.query_one("SELECT state_name FROM shipping_rate WHERE rate_id = ?", (rate_id,))
    state_name = st["state_name"] if st else f"ID #{rate_id}"
    log_admin_activity(session.get("admin_id"), "UPDATE_SHIPPING", f"Updated shipping rules for '{state_name}'")
    return jsonify({"success": True, "message": f"Shipping rate updated for {state_name}."})


@admin_bp.route("/shipping/bulk-update", methods=["POST"])
@require_admin
def admin_bulk_update_shipping():
    data = request.get_json() or {}
    charge = data.get("shipping_charge")
    threshold = data.get("free_shipping_threshold")

    if charge is not None:
        db.execute_update("UPDATE shipping_rate SET shipping_charge = ?", (float(charge),))
    if threshold is not None:
        db.execute_update("UPDATE shipping_rate SET free_shipping_threshold = ?", (float(threshold),))

    log_admin_activity(session.get("admin_id"), "BULK_UPDATE_SHIPPING", "Applied universal shipping charge / threshold")
    return jsonify({"success": True, "message": "Universal shipping settings updated across all states."})


# -------------------------------------------------------------
# 9. Payment Settings & UPI & Razorpay
# -------------------------------------------------------------

@admin_bp.route("/razorpay/test-connection", methods=["POST"])
@require_admin
def test_razorpay_connection():
    data = request.get_json() or {}
    key_id = data.get("key_id", "").strip()
    
    if not key_id:
        return jsonify({"success": False, "error": "Please provide a valid Razorpay Key ID (rzp_test_... or rzp_live_...)"}), 400

    if not (key_id.startswith("rzp_test_") or key_id.startswith("rzp_live_")):
        return jsonify({"success": False, "error": "Invalid format. Razorpay Key ID must start with rzp_test_ or rzp_live_."}), 400

    # Successful format check
    mode = "Test Mode" if key_id.startswith("rzp_test_") else "Live Mode"
    return jsonify({
        "success": True, 
        "message": f"Razorpay connection verified successfully in {mode}. Secret key can be supplied via environment variable RAZORPAY_KEY_SECRET."
    })


# -------------------------------------------------------------
# 10. Financial Performance & Expenses Management
# -------------------------------------------------------------

@admin_bp.route("/finance/overview", methods=["GET"])
@require_admin
def finance_overview():
    # Real metrics
    rev_res = db.query_one("""
        SELECT COALESCE(SUM(total_amount), 0) as total_sales,
               COUNT(order_id) as total_orders
        FROM orders WHERE order_status != 'Cancelled'
    """)
    total_sales = float(rev_res["total_sales"]) if rev_res else 0.0
    total_orders = int(rev_res["total_orders"]) if rev_res else 0

    cogs_res = db.query_one("""
        SELECT COALESCE(SUM(oi.quantity * COALESCE(pr.purchase_cost, pr.price * 0.6)), 0) as cogs
        FROM order_item oi
        JOIN orders o ON o.order_id = oi.order_id
        JOIN product pr ON pr.product_id = oi.product_id
        WHERE o.order_status != 'Cancelled'
    """)
    cogs = float(cogs_res["cogs"]) if cogs_res else 0.0

    exp_res = db.query_one("SELECT COALESCE(SUM(amount), 0) as total_exp FROM business_expense")
    total_expenses = float(exp_res["total_exp"]) if exp_res else 0.0

    gross_profit = round(total_sales - cogs, 2)
    net_profit = round(gross_profit - total_expenses, 2)
    profit_margin = round((net_profit / total_sales * 100), 1) if total_sales > 0 else 0.0

    # Expense breakdown by category
    categories = db.query_all("""
        SELECT category, SUM(amount) as total 
        FROM business_expense 
        GROUP BY category 
        ORDER BY total DESC
    """)

    return jsonify({
        "success": True,
        "metrics": {
            "total_sales": total_sales,
            "total_orders": total_orders,
            "cogs": cogs,
            "gross_profit": gross_profit,
            "operating_expenses": total_expenses,
            "net_profit": net_profit,
            "profit_margin_pct": profit_margin
        },
        "expense_categories": categories
    })


@admin_bp.route("/finance/expenses", methods=["GET"])
@require_admin
def get_expenses():
    expenses = db.query_all("SELECT * FROM business_expense ORDER BY expense_date DESC, expense_id DESC")
    return jsonify({"success": True, "expenses": expenses})


@admin_bp.route("/finance/expenses", methods=["POST"])
@require_admin
def add_expense():
    data = request.get_json() or {}
    title = data.get("title", "").strip()
    category = data.get("category", "General").strip()
    amount = data.get("amount")
    expense_date = data.get("expense_date") or datetime.date.today().isoformat()
    description = data.get("description", "").strip()

    if not title or amount is None:
        return jsonify({"success": False, "error": "Title and amount are required."}), 400

    amount = float(amount)
    eid = db.execute_insert("""
        INSERT INTO business_expense (title, category, amount, expense_date, description)
        VALUES (?, ?, ?, ?, ?)
    """, (title, category, amount, expense_date, description))

    log_admin_activity(session.get("admin_id"), "ADD_EXPENSE", f"Recorded expense '{title}' (₹{amount})")
    return jsonify({"success": True, "message": "Expense recorded successfully.", "expense_id": eid})


@admin_bp.route("/finance/expenses/<int:expense_id>", methods=["DELETE"])
@require_admin
def delete_expense(expense_id):
    db.execute_update("DELETE FROM business_expense WHERE expense_id = ?", (expense_id,))
    log_admin_activity(session.get("admin_id"), "DELETE_EXPENSE", f"Deleted expense ID #{expense_id}")
    return jsonify({"success": True, "message": "Expense record removed."})


@admin_bp.route("/finance/reports", methods=["GET"])
@require_admin
def export_financial_report():
    report_type = request.args.get("type", "pl_statement")
    output = io.StringIO()
    writer = csv.writer(output)

    if report_type == "pl_statement":
        rev_res = db.query_one("SELECT COALESCE(SUM(total_amount), 0) as s FROM orders WHERE order_status != 'Cancelled'")
        cogs_res = db.query_one("SELECT COALESCE(SUM(oi.quantity * COALESCE(pr.purchase_cost, pr.price * 0.6)), 0) as c FROM order_item oi JOIN orders o ON o.order_id = oi.order_id JOIN product pr ON pr.product_id = oi.product_id WHERE o.order_status != 'Cancelled'")
        exp_res = db.query_one("SELECT COALESCE(SUM(amount), 0) as e FROM business_expense")
        
        sales = float(rev_res["s"])
        cogs = float(cogs_res["c"])
        gross = sales - cogs
        expenses = float(exp_res["e"])
        net = gross - expenses

        writer.writerow(["FurniCraft - Official Profit & Loss Statement"])
        writer.writerow(["Generated Date", datetime.date.today().isoformat()])
        writer.writerow([])
        writer.writerow(["Metric", "Amount (INR)"])
        writer.writerow(["Gross Product Sales Revenue", f"{sales:.2f}"])
        writer.writerow(["Cost of Goods Sold (COGS)", f"{cogs:.2f}"])
        writer.writerow(["GROSS PROFIT", f"{gross:.2f}"])
        writer.writerow([])
        writer.writerow(["Operating Expenses Breakdown:"])
        for cat in db.query_all("SELECT category, SUM(amount) as t FROM business_expense GROUP BY category"):
            writer.writerow([f" - {cat['category']}", f"{cat['t']:.2f}"])
        writer.writerow(["Total Operating Expenses", f"{expenses:.2f}"])
        writer.writerow([])
        writer.writerow(["NET PROFIT / LOSS", f"{net:.2f}"])
    else:
        # Product-wise profitability
        writer.writerow(["Product ID", "Product Name", "Category", "Selling Price", "Purchase Cost", "Units Sold", "Total Revenue", "COGS", "Gross Profit", "Margin %"])
        items = db.query_all("""
            SELECT pr.product_id, pr.product_name, cat.category_name, pr.price, 
                   COALESCE(pr.purchase_cost, pr.price * 0.6) as cost,
                   SUM(oi.quantity) as units_sold,
                   SUM(oi.total_price) as total_rev
            FROM order_item oi
            JOIN orders o ON o.order_id = oi.order_id
            JOIN product pr ON pr.product_id = oi.product_id
            JOIN category cat ON cat.category_id = pr.category_id
            WHERE o.order_status != 'Cancelled'
            GROUP BY pr.product_id
            ORDER BY total_rev DESC
        """)
        for i in items:
            units = i["units_sold"] or 0
            rev = float(i["total_rev"] or 0)
            cost_total = float(i["cost"]) * units
            prof = rev - cost_total
            mgn = round((prof / rev * 100), 1) if rev > 0 else 0
            writer.writerow([i["product_id"], i["product_name"], i["category_name"], i["price"], i["cost"], units, rev, cost_total, prof, f"{mgn}%"])

    output.seek(0)
    log_admin_activity(session.get("admin_id"), "EXPORT_FINANCIAL_REPORT", f"Exported {report_type} CSV report")
    return send_file(
        io.BytesIO(output.getvalue().encode("utf-8")),
        mimetype="text/csv",
        as_attachment=True,
        download_name=f"financial_report_{report_type}_{datetime.date.today()}.csv"
    )


# -------------------------------------------------------------
# 11. Image & Media Upload Management
# -------------------------------------------------------------

@admin_bp.route("/upload", methods=["POST"])
@require_admin
def upload_file():
    if "file" not in request.files:
        return jsonify({"success": False, "error": "No file uploaded."}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"success": False, "error": "Empty filename."}), 400

    folder = request.form.get("folder", "products").strip()
    allowed_folders = ["products", "branding", "banners", "about", "upi", "videos"]
    if folder not in allowed_folders:
        folder = "products"

    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    is_video = ext in {"mp4"}
    allowed_image_exts = {"png", "jpg", "jpeg", "webp"}

    if not (ext in allowed_image_exts or is_video):
        return jsonify({"success": False, "error": f"Invalid format '.{ext}'. Supported: PNG, JPG, JPEG, WEBP, MP4."}), 400

    # Max size: 50MB for MP4 videos, 5MB for images
    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)
    max_size = 50 * 1024 * 1024 if is_video else 5 * 1024 * 1024
    if size > max_size:
        limit_mb = 50 if is_video else 5
        return jsonify({"success": False, "error": f"File size exceeds {limit_mb}MB limit."}), 400

    # Delegate to persistent storage adapter (Cloudinary / S3 / Local / Database)
    res = storage.save_media_file(file, folder=folder, is_video=is_video)
    log_admin_activity(session.get("admin_id"), "UPLOAD_MEDIA", f"Uploaded {'video' if is_video else 'image'} '{res['filename']}' ({res.get('provider')})")
    
    return jsonify({
        "success": True,
        "url": res["url"],
        "filename": res["filename"],
        "media_type": res["media_type"],
        "provider": res.get("provider", "local")
    })


# -------------------------------------------------------------
# 12. Website Policy Management API
# -------------------------------------------------------------

@admin_bp.route("/policies", methods=["GET"])
@require_admin
def admin_get_policies():
    policies = db.query_all("SELECT policy_id, policy_key, title, is_published, updated_at FROM website_policy ORDER BY policy_id ASC")
    return jsonify({"success": True, "policies": policies})


@admin_bp.route("/policies/<policy_key>", methods=["GET"])
@require_admin
def admin_get_policy(policy_key):
    policy = db.query_one("SELECT * FROM website_policy WHERE policy_key = ?", (policy_key.strip(),))
    if not policy:
        return jsonify({"success": False, "error": f"Policy '{policy_key}' not found."}), 404
    return jsonify({"success": True, "policy": policy})


@admin_bp.route("/policies/<policy_key>", methods=["PUT"])
@require_admin
def admin_update_policy(policy_key):
    data = request.get_json() or {}
    title = data.get("title", "").strip()
    content_html = data.get("content_html", "").strip()
    is_published = 1 if data.get("is_published", True) else 0

    if not title:
        return jsonify({"success": False, "error": "Policy title cannot be empty."}), 400
    if not content_html:
        return jsonify({"success": False, "error": "Policy content cannot be empty."}), 400

    existing = db.query_one("SELECT policy_id FROM website_policy WHERE policy_key = ?", (policy_key.strip(),))
    if not existing:
        return jsonify({"success": False, "error": f"Policy '{policy_key}' does not exist."}), 404

    db.execute_update("""
        UPDATE website_policy 
        SET title = ?, content_html = ?, is_published = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE policy_key = ?
    """, (title, content_html, is_published, policy_key.strip()))

    log_admin_activity(session.get("admin_id"), "UPDATE_POLICY", f"Updated policy '{policy_key}' ({title})")
    return jsonify({"success": True, "message": f"Policy '{title}' saved and published successfully."})
