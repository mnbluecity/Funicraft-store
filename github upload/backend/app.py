import os
import sys
import json
import uuid
import datetime
import decimal
import hmac
import hashlib
import io
from urllib.parse import unquote, urlparse
from flask import Flask, request, jsonify, send_from_directory, session, Response
from flask.json.provider import DefaultJSONProvider
from werkzeug.exceptions import HTTPException

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")

sys.path.insert(0, os.path.join(BASE_DIR, "backend"))
import db
import storage
from admin_api import admin_bp

class AppJSONProvider(DefaultJSONProvider):
    def default(self, o):
        if isinstance(o, decimal.Decimal):
            return float(o)
        if isinstance(o, (datetime.date, datetime.datetime)):
            return o.isoformat()
        return super().default(o)


app = Flask(__name__, static_folder=None)

# Production security configurations
app.secret_key = os.environ.get("SECRET_KEY", "furniture-secret-key-super-secure-token-2026")
app.json = AppJSONProvider(app)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_NAME="fc_customer_session",
    SESSION_COOKIE_SECURE=bool(os.environ.get("FLASK_ENV") == "production" and os.environ.get("SESSION_COOKIE_SECURE", "true").lower() == "true"),
    PERMANENT_SESSION_LIFETIME=datetime.timedelta(days=60),
    SESSION_REFRESH_EACH_REQUEST=True,
    MAX_CONTENT_LENGTH=55 * 1024 * 1024,  # Max 55MB upload limit (covers 50MB MP4 videos)
    PROPAGATE_EXCEPTIONS=False,
    TRAP_HTTP_EXCEPTIONS=False,
)

app.register_blueprint(admin_bp)


def _restore_vercel_path(environ, start_response):
    """Vercel /api/*.py functions often strip PATH_INFO to '/' which would 404 Flask routes."""
    path = environ.get("PATH_INFO") or ""
    uri = environ.get("REQUEST_URI") or environ.get("RAW_URI") or ""
    invoke = environ.get("HTTP_X_INVOKE_PATH") or ""
    raw = uri.split("?")[0] if uri else ""
    if raw.startswith("http"):
        raw = urlparse(raw).path
    raw = unquote(raw or invoke or "")

    stripped = path in ("", "/", "/index.py", "/api", "/api/", "/api/index", "/api/index.py")
    if stripped and raw.startswith("/") and raw not in ("/", "/api", "/api/", "/api/index", "/api/index.py"):
        environ["PATH_INFO"] = raw
        path = raw

    method = (environ.get("REQUEST_METHOD") or "GET").upper()
    if method in ("POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
        if path in ("/", "/orders", "/orders/", "/api"):
            environ["PATH_INFO"] = "/api/orders"
        elif path in ("/verify", "/cart/verify", "/cart/verify/"):
            environ["PATH_INFO"] = "/api/cart/verify"
        elif "cart/verify" in (raw or ""):
            environ["PATH_INFO"] = "/api/cart/verify"
        elif raw.rstrip("/").endswith("/orders") or raw.rstrip("/").endswith("/orders/place"):
            environ["PATH_INFO"] = "/api/orders" if raw.rstrip("/").endswith("/orders") else "/api/orders/place"

    return _flask_wsgi(environ, start_response)


_flask_wsgi = app.wsgi_app
app.wsgi_app = _restore_vercel_path


@app.teardown_appcontext
def _teardown_db(err):
    db.close_scoped(err)


@app.after_request
def _add_api_headers(resp):
    origin = request.headers.get("Origin")
    if origin:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Credentials"] = "true"
        resp.headers["Vary"] = "Origin"
    resp.headers.setdefault("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept")
    resp.headers.setdefault("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
    return resp


@app.errorhandler(HTTPException)
def _http_error(err):
    if request.path.startswith("/api/") or request.path.startswith("/orders") or request.path.startswith("/cart"):
        return jsonify({
            "success": False,
            "error": err.description or err.name,
            "status": err.code,
            "path": request.path,
        }), err.code
    return err


@app.errorhandler(Exception)
def _unhandled_error(err):
    if isinstance(err, HTTPException):
        return _http_error(err)
    print(f"Unhandled server error: {err}")
    db.close_scoped(err=err)
    return jsonify({
        "success": False,
        "error": f"Server error: {str(err)}",
        "status": 500,
    }), 500


@app.route("/api/<path:ignored>", methods=["OPTIONS"])
@app.route("/orders", methods=["OPTIONS"])
@app.route("/cart/verify", methods=["OPTIONS"])
def _api_options(ignored=None):
    return ("", 204)


# -------------------------------------------------------------
# System Diagnostic & Health API
# -------------------------------------------------------------

@app.route("/api/health", methods=["GET"])
def health_check():
    db_status = db.health_check()
    return jsonify({
        "status": "online",
        "app_name": "FurniCraft Furniture E-Commerce",
        "version": "2.6.0-auth-persist",
        "environment": os.environ.get("FLASK_ENV", "production"),
        "serverless": bool(os.environ.get("VERCEL") == "1"),
        "storage_provider": storage.get_storage_provider(),
        "database": db_status
    })


# -------------------------------------------------------------
# Static Frontend & Media Serving
# -------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/pages/<path:filename>")
def serve_page(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "pages"), filename)


@app.route("/assets/<path:filename>")
def serve_asset(filename):
    # Check if this is an uploaded asset in images/uploads
    if filename.startswith("images/uploads/"):
        parts = filename.replace("images/uploads/", "").split("/", 1)
        if len(parts) == 2:
            folder, fname = parts
            data, mime = storage.get_media_from_storage(folder, fname)
            if data and mime:
                return Response(data, mimetype=mime, headers={"Cache-Control": "public, max-age=86400"})
    
    return send_from_directory(os.path.join(FRONTEND_DIR, "assets"), filename)


@app.route("/admin")
@app.route("/admin/")
def serve_admin():
    return send_from_directory(os.path.join(FRONTEND_DIR, "admin"), "index.html")


@app.route("/admin/login")
@app.route("/admin/login/")
def serve_admin_login_page():
    return send_from_directory(os.path.join(FRONTEND_DIR, "admin"), "login.html")


@app.route("/admin/<path:filename>")
def serve_admin_static(filename):
    return send_from_directory(os.path.join(FRONTEND_DIR, "admin"), filename)


# -------------------------------------------------------------
# Customer Policy Pages Serving
# -------------------------------------------------------------

@app.route("/store-policy")
@app.route("/terms-of-service")
@app.route("/refund-policy")
@app.route("/shipping-policy")
@app.route("/privacy-policy")
def serve_policy_page():
    return send_from_directory(os.path.join(FRONTEND_DIR, "pages"), "policy.html")


# -------------------------------------------------------------
# Public Website Policies API
# -------------------------------------------------------------

@app.route("/api/policies", methods=["GET"])
def get_public_policies():
    policies = db.query_all("SELECT policy_key, title, updated_at, is_published FROM website_policy WHERE is_published = 1 ORDER BY policy_id ASC")
    return jsonify({"success": True, "policies": policies})


@app.route("/api/policies/<policy_key>", methods=["GET"])
def get_public_policy(policy_key):
    policy = db.query_one("SELECT * FROM website_policy WHERE policy_key = ?", (policy_key.strip(),))
    if not policy:
        return jsonify({"success": False, "error": "Policy not found"}), 404
    return jsonify({"success": True, "policy": policy})


# -------------------------------------------------------------
# Public Website Settings & Dynamic Theming API
# -------------------------------------------------------------

@app.route("/api/settings/public", methods=["GET"])
def get_public_settings():
    rows = db.query_all("SELECT setting_key, setting_value FROM website_settings")
    settings = {}
    for r in rows:
        try:
            settings[r["setting_key"]] = json.loads(r["setting_value"])
        except Exception:
            settings[r["setting_key"]] = r["setting_value"]

    # Redact any private credentials from razorpay
    if "razorpay_config" in settings:
        rzp = settings["razorpay_config"]
        key_id = os.environ.get("RAZORPAY_KEY_ID") or rzp.get("key_id", "")
        settings["razorpay_public"] = {
            "key_id": key_id,
            "test_mode": rzp.get("test_mode", True),
            "is_enabled": rzp.get("is_enabled", False)
        }
        settings.pop("razorpay_config", None)

    # Provide convenient shorthand aliases for frontend consumers
    settings["theme"] = settings.get("theme_colors", {})
    settings["identity"] = settings.get("website_identity", {})
    settings["hero"] = settings.get("hero_banner", {})
    settings["about"] = settings.get("about_us", {})
    settings["upi"] = settings.get("upi_details", {})
    settings["contact"] = settings.get("contact_settings", {})
    settings["app_downloads"] = settings.get("app_download_settings", {})

    return jsonify({"success": True, "settings": settings})


# -------------------------------------------------------------
# State-Wise Shipping Calculation API
# -------------------------------------------------------------

@app.route("/api/shipping/calculate", methods=["GET", "POST"])
def calculate_shipping():
    if request.method == "POST":
        data = request.get_json() or {}
    else:
        data = request.args

    state_name = str(data.get("state") or "").strip()
    try:
        subtotal = float(data.get("subtotal") or 0.0)
    except (ValueError, TypeError):
        subtotal = 0.0

    payment_method = str(data.get("payment_method") or "UPI").strip()

    # Match state from shipping_rate
    rate = None
    if state_name:
        rate = db.query_one("SELECT * FROM shipping_rate WHERE LOWER(state_name) = LOWER(?)", (state_name,))
    
    if not rate:
        # Fallback to general default
        rate = {
            "state_name": state_name or "Default Zone",
            "shipping_charge": 999.00,
            "cod_charge": 99.00,
            "is_enabled": 1,
            "free_shipping_threshold": 15000.00
        }

    is_enabled = bool(rate.get("is_enabled", 1))
    threshold = float(rate.get("free_shipping_threshold", 15000.0))
    raw_charge = float(rate.get("shipping_charge", 999.0))
    shipping_charge = 0.0 if (subtotal >= threshold or subtotal == 0) else raw_charge
    cod_charge = float(rate.get("cod_charge", 99.0)) if payment_method == "Cash" else 0.0

    return jsonify({
        "success": True,
        "state_name": rate.get("state_name", state_name),
        "is_enabled": is_enabled,
        "is_deliverable": is_enabled,
        "is_free": subtotal >= threshold,
        "shipping_charge": shipping_charge,
        "cod_charge": cod_charge,
        "free_shipping": subtotal >= threshold,
        "free_shipping_threshold": threshold,
        "total_shipping": shipping_charge + cod_charge
    })


# -------------------------------------------------------------
# Categories API
# -------------------------------------------------------------

@app.route("/api/categories", methods=["GET"])
def get_categories():
    sql = """
        SELECT c.category_id, c.category_name, c.description, c.image_url, c.icon,
               COUNT(p.product_id) AS product_count
        FROM category c
        LEFT JOIN product p ON p.category_id = c.category_id
        GROUP BY c.category_id, c.category_name, c.description, c.image_url, c.icon
        ORDER BY c.category_id ASC
    """
    categories = db.query_all(sql)
    return jsonify({"success": True, "categories": categories})


# -------------------------------------------------------------
# Products API
# -------------------------------------------------------------

@app.route("/api/products", methods=["GET"])
def get_products():
    category = request.args.get("category")
    q = request.args.get("q", "").strip()
    min_price = request.args.get("min_price", type=float)
    max_price = request.args.get("max_price", type=float)
    material = request.args.get("material")
    color = request.args.get("color")
    in_stock = request.args.get("in_stock")
    is_featured = request.args.get("featured", type=int)
    is_bestseller = request.args.get("bestseller", type=int)
    is_new = request.args.get("new", type=int)
    sort = request.args.get("sort", "default")
    page = max(1, request.args.get("page", 1, type=int))
    limit = min(50, max(1, request.args.get("limit", 20, type=int)))
    offset = (page - 1) * limit

    conditions = ["1=1"]
    params = []

    if category:
        if category.isdigit():
            conditions.append("p.category_id = ?")
            params.append(int(category))
        else:
            conditions.append("LOWER(cat.category_name) = LOWER(?)")
            params.append(category)

    if q:
        conditions.append("(p.product_name LIKE ? OR p.description LIKE ? OR cat.category_name LIKE ?)")
        search_term = f"%{q}%"
        params.extend([search_term, search_term, search_term])

    if min_price is not None:
        conditions.append("p.price >= ?")
        params.append(min_price)

    if max_price is not None:
        conditions.append("p.price <= ?")
        params.append(max_price)

    if material:
        conditions.append("p.material LIKE ?")
        params.append(f"%{material}%")

    if color:
        conditions.append("p.color LIKE ?")
        params.append(f"%{color}%")

    if in_stock in ("1", "true", "yes"):
        conditions.append("p.stock_quantity > 0")

    if is_featured:
        conditions.append("p.is_featured = 1")

    if is_bestseller:
        conditions.append("p.is_bestseller = 1")

    if is_new:
        conditions.append("p.is_new = 1")

    where_clause = " AND ".join(conditions)

    sort_map = {
        "price_asc": "p.price ASC",
        "price_desc": "p.price DESC",
        "name_asc": "p.product_name ASC",
        "name_desc": "p.product_name DESC",
        "rating": "p.rating DESC",
        "bestseller": "p.is_bestseller DESC, p.product_id DESC",
        "newest": "p.is_new DESC, p.product_id DESC",
        "default": "p.is_featured DESC, p.product_id ASC"
    }
    order_clause = sort_map.get(sort, "p.is_featured DESC, p.product_id ASC")

    # Count total
    count_sql = f"""
        SELECT COUNT(p.product_id) AS total
        FROM product p
        JOIN category cat ON cat.category_id = p.category_id
        WHERE {where_clause}
    """
    total_row = db.query_one(count_sql, tuple(params))
    total_products = total_row["total"] if total_row else 0

    # Query products
    products_sql = f"""
        SELECT p.*, cat.category_name
        FROM product p
        JOIN category cat ON cat.category_id = p.category_id
        WHERE {where_clause}
        ORDER BY {order_clause}
        LIMIT ? OFFSET ?
    """
    query_params = tuple(params + [limit, offset])
    products = db.query_all(products_sql, query_params)

    return jsonify({
        "success": True,
        "products": products,
        "total": total_products,
        "page": page,
        "limit": limit,
        "pages": (total_products + limit - 1) // limit if limit > 0 else 1
    })


@app.route("/api/products/<int:product_id>", methods=["GET"])
def get_product_details(product_id):
    sql = """
        SELECT p.*, cat.category_name, cat.description AS category_desc
        FROM product p
        JOIN category cat ON cat.category_id = p.category_id
        WHERE p.product_id = ?
    """
    product = db.query_one(sql, (product_id,))
    if not product:
        return jsonify({"success": False, "error": "Product not found"}), 404

    # Related products from same category
    related = db.query_all("""
        SELECT product_id, product_name, price, original_price, image_url, rating, review_count
        FROM product
        WHERE category_id = ? AND product_id != ?
        LIMIT 4
    """, (product["category_id"], product_id))
    product["related_products"] = related

    # Reviews
    reviews = db.query_all("""
        SELECT r.*, c.name AS customer_name
        FROM customer_review r
        JOIN customer c ON c.customer_id = r.customer_id
        WHERE r.product_id = ?
        ORDER BY r.review_date DESC
    """, (product_id,))
    product["reviews"] = reviews

    return jsonify({"success": True, "product": product})


# -------------------------------------------------------------
# Customer Auth & Profiles API
# -------------------------------------------------------------

def _cookie_secure():
    return bool(request.is_secure or os.environ.get("VERCEL") == "1")


def _as_customer_id(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return int(float(value))


def _keep_customer_signed_in(customer_id):
    session.permanent = True
    session["customer_id"] = _as_customer_id(customer_id)


def _attach_login_cookie(resp, customer_id):
    resp.set_cookie(
        "fc_uid",
        str(_as_customer_id(customer_id)),
        max_age=60 * 24 * 60 * 60,
        httponly=True,
        samesite="Lax",
        secure=_cookie_secure(),
        path="/",
    )
    return resp


def _clear_login_cookie(resp):
    resp.delete_cookie("fc_uid", path="/")
    return resp


def _current_customer_id():
    cid = session.get("customer_id")
    if cid:
        return cid
    raw = request.cookies.get("fc_uid")
    if raw and str(raw).isdigit():
        cid = int(raw)
        _keep_customer_signed_in(cid)
        return cid
    return None


def _phone_digits(value):
    return "".join(ch for ch in str(value or "") if ch.isdigit())[-10:]


def _db_not_persistent():
    return bool(db.IS_VERCEL and not db.IS_POSTGRES)


def _persist_error():
    return jsonify({
        "success": False,
        "error": "Database is not connected. Add DATABASE_URL (Neon Postgres) in Vercel Environment Variables, then Redeploy."
    }), 503


def _sign_in_customer(customer):
    _keep_customer_signed_in(customer["customer_id"])
    resp = jsonify({
        "success": True,
        "message": "Login successful!",
        "customer": _public_customer(customer)
    })
    return _attach_login_cookie(resp, customer["customer_id"])


def _find_customer_by_identifier(identifier):
    ident = (identifier or "").strip()
    if not ident:
        return None
    customer = db.query_one("SELECT * FROM customer WHERE LOWER(email) = LOWER(?)", (ident.lower(),))
    if customer:
        return customer
    digits = _phone_digits(ident)
    if len(digits) < 10:
        return None
    customer = db.query_one("SELECT * FROM customer WHERE phone = ?", (digits,))
    if customer:
        return customer
    customer = db.query_one("SELECT * FROM customer WHERE phone = ?", (ident,))
    if customer:
        return customer
    customer = db.query_one("SELECT * FROM customer WHERE phone LIKE ?", ("%" + digits,))
    if customer:
        return customer
    for row in db.query_all("SELECT * FROM customer"):
        if _phone_digits(row.get("phone")) == digits:
            return row
    return None


def _cod_advance_percent():
    try:
        row = db.query_one("SELECT setting_value FROM website_settings WHERE setting_key = 'payment_methods'")
        if not row:
            return 10.0
        cfg = json.loads(row["setting_value"]) if isinstance(row.get("setting_value"), str) else (row.get("setting_value") or {})
        pct = float((cfg.get("cod") or {}).get("advance_percent", 10))
        return max(0.0, min(100.0, pct))
    except Exception:
        return 10.0


def _public_customer(row):
    if not row:
        return None
    return {
        "customer_id": row["customer_id"],
        "name": row.get("name") or "",
        "phone": row.get("phone") or "",
        "email": row.get("email") or "",
        "address": row.get("address") or "",
        "city": row.get("city") or "",
        "state": row.get("state") or "",
        "pincode": row.get("pincode") or "",
    }


@app.route("/api/auth/register", methods=["POST"])
def customer_register():
    try:
        if _db_not_persistent():
            return _persist_error()

        data = request.get_json(silent=True) or {}
        name = str(data.get("name") or "").strip()
        phone = _phone_digits(data.get("phone"))
        email = str(data.get("email") or "").strip().lower()
        address = str(data.get("address") or "").strip() or "Not provided"
        city = str(data.get("city") or "").strip() or "Not provided"
        state = str(data.get("state") or "").strip() or "Not provided"
        pincode = str(data.get("pincode") or "").strip() or "000000"

        if not name or not phone or not email:
            return jsonify({"success": False, "error": "Name, phone and email are required."}), 400
        if len(phone) < 10:
            return jsonify({"success": False, "error": "Please enter a valid 10-digit phone number."}), 400
        if "@" not in email:
            return jsonify({"success": False, "error": "Please enter a valid email address."}), 400

        existing_email = _find_customer_by_identifier(email)
        if existing_email:
            return _sign_in_customer(existing_email)

        existing_phone = _find_customer_by_identifier(phone)
        if existing_phone:
            return _sign_in_customer(existing_phone)

        cid = db.execute_insert(
            """
            INSERT INTO customer (name, phone, email, address, city, state, pincode, password_hash)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (name, phone, email, address, city, state, pincode, "")
        )
        customer = None
        if cid:
            customer = db.query_one(
                "SELECT customer_id, name, phone, email, address, city, state, pincode FROM customer WHERE customer_id = ?",
                (cid,)
            )
        if not customer:
            customer = db.query_one(
                "SELECT customer_id, name, phone, email, address, city, state, pincode FROM customer WHERE LOWER(email) = LOWER(?)",
                (email,)
            )
        if not customer:
            customer = _find_customer_by_identifier(email) or _find_customer_by_identifier(phone)
        if not customer:
            return jsonify({"success": False, "error": "Account could not be saved. Please try again."}), 500

        return _sign_in_customer(customer)
    except Exception as e:
        print(f"Register error: {e}")
        existing = _find_customer_by_identifier(email) if 'email' in locals() else None
        if not existing and 'phone' in locals():
            existing = _find_customer_by_identifier(phone)
        if existing:
            return _sign_in_customer(existing)
        if _db_not_persistent():
            return _persist_error()
        return jsonify({"success": False, "error": "Could not create account. Please try again."}), 500


@app.route("/api/auth/login", methods=["POST"])
def customer_login():
    try:
        if _db_not_persistent():
            return _persist_error()

        data = request.get_json(silent=True) or {}
        identifier = str(data.get("identifier") or data.get("email") or data.get("phone") or "").strip()

        if not identifier:
            return jsonify({"success": False, "error": "Email or phone number is required."}), 400

        customer = _find_customer_by_identifier(identifier)
        if not customer:
            return jsonify({"success": False, "error": "No account found with this email or phone number. Please sign up first."}), 404

        return _sign_in_customer(customer)
    except Exception as e:
        print(f"Login error: {e}")
        if _db_not_persistent():
            return _persist_error()
        return jsonify({"success": False, "error": "Login failed. Please try again."}), 500


@app.route("/api/auth/logout", methods=["POST"])
def customer_logout():
    session.pop("customer_id", None)
    session.permanent = False
    resp = jsonify({"success": True, "message": "Logged out successfully."})
    return _clear_login_cookie(resp)


@app.route("/api/auth/me", methods=["GET"])
def customer_me():
    try:
        cid = _current_customer_id()
        if not cid:
            return jsonify({"success": True, "logged_in": False, "customer": None})

        customer = db.query_one("SELECT customer_id, name, phone, email, address, city, state, pincode FROM customer WHERE customer_id = ?", (cid,))
        if not customer:
            session.pop("customer_id", None)
            resp = jsonify({"success": True, "logged_in": False, "customer": None})
            return _clear_login_cookie(resp)

        resp = jsonify({"success": True, "logged_in": True, "customer": _public_customer(customer)})
        return _attach_login_cookie(resp, customer["customer_id"])
    except Exception as e:
        print(f"Auth me error: {e}")
        return jsonify({"success": True, "logged_in": False, "customer": None})


@app.route("/api/customer/profile", methods=["PUT"])
def update_customer_profile():
    cid = _current_customer_id()
    if not cid:
        return jsonify({"success": False, "error": "Unauthorized"}), 401

    data = request.get_json() or {}
    name = data.get("name", "").strip()
    phone = _phone_digits(data.get("phone"))
    address = data.get("address", "").strip()
    city = data.get("city", "").strip()
    state = data.get("state", "").strip()
    pincode = data.get("pincode", "").strip()

    sql = """
        UPDATE customer
        SET name = ?, phone = ?, address = ?, city = ?, state = ?, pincode = ?
        WHERE customer_id = ?
    """
    if len(phone) < 10:
        return jsonify({"success": False, "error": "Please enter a valid 10-digit phone number."}), 400
    db.execute_update(sql, (name, phone, address, city, state, pincode, cid))
    customer = db.query_one("SELECT customer_id, name, phone, email, address, city, state, pincode FROM customer WHERE customer_id = ?", (cid,))
    return jsonify({"success": True, "message": "Profile updated successfully!", "customer": _public_customer(customer)})


# -------------------------------------------------------------
# Customer Orders & History API
# -------------------------------------------------------------

@app.route("/api/customer/orders", methods=["GET"])
def get_customer_orders():
    cid = _current_customer_id()
    if not cid:
        return jsonify({"success": False, "error": "Unauthorized"}), 401

    orders_sql = """
        SELECT o.order_id, o.order_date, o.required_date, o.order_status, o.total_amount,
               p.payment_id, p.payment_method, p.payment_status, p.transaction_id, p.amount AS paid_amount,
               e.name AS managed_by_name
        FROM orders o
        LEFT JOIN payment p ON p.order_id = o.order_id
        LEFT JOIN employee e ON e.employee_id = o.employee_id
        WHERE o.customer_id = ?
        ORDER BY o.order_id DESC
    """
    orders = db.query_all(orders_sql, (cid,))

    for o in orders:
        items_sql = """
            SELECT oi.*, pr.product_name, pr.image_url, pr.unit
            FROM order_item oi
            JOIN product pr ON pr.product_id = oi.product_id
            WHERE oi.order_id = ?
        """
        o["items"] = db.query_all(items_sql, (o["order_id"],))
        paid = float(o.get("paid_amount") or 0)
        total = float(o.get("total_amount") or 0)
        o["remaining_on_delivery"] = round(max(0.0, total - paid), 2) if (o.get("payment_method") == "Cash") else 0.0

    return jsonify({"success": True, "orders": orders})


# -------------------------------------------------------------
# Cart Verification & Live Stock API
# -------------------------------------------------------------

@app.route("/api/cart/verify", methods=["POST"])
@app.route("/api/cart-verify", methods=["POST"])
@app.route("/cart/verify", methods=["POST"])
def verify_cart():
    try:
        data = request.get_json(silent=True) or {}
        items = data.get("items", [])
        if not items:
            return jsonify({
                "success": True,
                "items": [],
                "subtotal": 0.0,
                "shipping": 0.0,
                "discount": 0.0,
                "total": 0.0
            })

        verified_items = []
        subtotal = 0.0

        for it in items:
            pid = it.get("product_id")
            if not pid:
                continue
            qty = max(1, int(it.get("quantity", 1)))
            prod = db.query_one("SELECT * FROM product WHERE product_id = ?", (pid,))
            if not prod:
                continue

            available = int(prod.get("stock_quantity") or 0)
            actual_qty = min(qty, available) if available > 0 else 0
            price = float(prod.get("price") or 0.0)
            item_total = round(price * actual_qty, 2)

            verified_items.append({
                "product_id": prod["product_id"],
                "product_name": prod["product_name"],
                "image_url": prod.get("image_url"),
                "price": price,
                "original_price": float(prod.get("original_price") or 0.0) if prod.get("original_price") else None,
                "stock_quantity": available,
                "requested_quantity": qty,
                "quantity": actual_qty,
                "unit": prod.get("unit", "piece"),
                "item_total": item_total,
                "in_stock": available > 0
            })
            subtotal += item_total

        subtotal = round(subtotal, 2)
        shipping = 0.0 if subtotal >= 15000.0 or subtotal == 0 else 999.0
        discount = round(subtotal * 0.05, 2) if subtotal > 30000.0 else 0.0
        total = round(max(0.0, subtotal - discount + shipping), 2)

        return jsonify({
            "success": True,
            "items": verified_items,
            "subtotal": subtotal,
            "shipping": shipping,
            "discount": discount,
            "total": total
        })
    except Exception as e:
        print(f"Error in verify_cart: {e}")
        return jsonify({"success": False, "error": f"Failed to verify cart: {str(e)}"}), 500


# -------------------------------------------------------------
# Checkout & Order Placement API (Retail & Wholesale)
# -------------------------------------------------------------

@app.route("/api/orders", methods=["POST"])
@app.route("/api/orders/place", methods=["POST"])
@app.route("/orders", methods=["POST"])
@app.route("/orders/place", methods=["POST"])
def place_order():
    try:
        data = request.get_json(silent=True) or {}
        items = data.get("items", [])
        cust_data = data.get("customer") or {}
        payment_method = str(data.get("payment_method") or "Cash").strip()
        payment_aliases = {
            "COD": "Cash",
            "CASH ON DELIVERY": "Cash",
            "CASH": "Cash",
            "CARD": "Credit Card",
            "CREDIT": "Credit Card",
            "DEBIT": "Debit Card",
            "DEBIT CARD": "Debit Card",
            "NETBANKING": "Net Banking",
            "NET BANKING": "Net Banking",
        }
        payment_method = payment_aliases.get(payment_method.upper(), payment_method)
        order_type = data.get("order_type", "retail")  # 'retail' or 'wholesale'
        is_booking = bool(data.get("is_booking", False))
        booking_amount = float(data.get("booking_amount") or 0.0)

        if not items:
            return jsonify({"success": False, "error": "Your shopping cart is empty."}), 400

        # Support customer properties from nested dict or flat fields
        c_name = (cust_data.get("name") or data.get("name") or "").strip()
        c_phone = _phone_digits(cust_data.get("phone") or data.get("phone") or "")
        c_email = (cust_data.get("email") or data.get("email") or "").strip().lower()
        c_address = (cust_data.get("address") or data.get("address") or "").strip()
        c_city = (cust_data.get("city") or data.get("city") or "").strip()
        c_state = (cust_data.get("state") or data.get("state") or "").strip()
        c_pincode = (cust_data.get("pincode") or data.get("pincode") or "").strip()

        # Login is compulsory before placing an order
        customer_id = _current_customer_id()
        if not customer_id:
            found = _find_customer_by_identifier(c_email) or _find_customer_by_identifier(c_phone)
            if found:
                customer_id = found["customer_id"]
                _keep_customer_signed_in(customer_id)
        if not customer_id:
            return jsonify({"success": False, "error": "Please login or create an account before placing an order.", "login_required": True}), 401
        if customer_id and (not c_name or not c_address or not c_state):
            cust_row = db.query_one("SELECT * FROM customer WHERE customer_id = ?", (customer_id,))
            if cust_row:
                c_name = c_name or cust_row.get("name", "")
                c_phone = c_phone or cust_row.get("phone", "")
                c_email = c_email or cust_row.get("email", "")
                c_address = c_address or cust_row.get("address", "")
                c_city = c_city or cust_row.get("city", "")
                c_state = c_state or cust_row.get("state", "")
                c_pincode = c_pincode or cust_row.get("pincode", "")

        if not c_name or not c_phone or not c_address or not c_city or not c_state or not c_pincode:
            return jsonify({"success": False, "error": "Please fill in complete contact details including WhatsApp phone number and delivery address."}), 400

        # Refresh signed-in customer from the latest address on the checkout form
        db.execute_update("""
            UPDATE customer
            SET name = ?, phone = ?, address = ?, city = ?, state = ?, pincode = ?
            WHERE customer_id = ?
        """, (c_name, c_phone, c_address, c_city, c_state, c_pincode, customer_id))
        _keep_customer_signed_in(customer_id)

        # Calculate real subtotal securely from database product prices
        subtotal = 0.0
        processed_items = []
        for it in items:
            pid = int(it.get("product_id"))
            qty = max(1, int(it.get("quantity", 1)))
            prod = db.query_one("SELECT product_id, product_name, price, stock_quantity FROM product WHERE product_id = ?", (pid,))
            if not prod:
                return jsonify({"success": False, "error": f"Product #{pid} is not available in our catalog."}), 400
            if prod.get("stock_quantity", 0) < qty:
                return jsonify({"success": False, "error": f"Insufficient stock for '{prod['product_name']}'. Only {prod['stock_quantity']} available."}), 400

            unit_price = float(prod["price"])
            item_total = round(unit_price * qty, 2)
            subtotal += item_total
            processed_items.append({
                "product_id": pid,
                "product_name": prod["product_name"],
                "unit_price": unit_price,
                "quantity": qty,
                "total_price": item_total
            })

        if not processed_items:
            return jsonify({"success": False, "error": "No valid products found in order."}), 400

        subtotal = round(subtotal, 2)

        # Calculate state shipping & COD fee
        rate = db.query_one("SELECT * FROM shipping_rate WHERE LOWER(state_name) = LOWER(?)", (c_state,))
        if rate:
            free_thresh = float(rate.get("free_shipping_threshold", 15000.0))
            shipping_fee = 0.0 if subtotal >= free_thresh else float(rate.get("shipping_charge", 999.0))
            cod_fee = float(rate.get("cod_charge", 99.0)) if payment_method == "Cash" else 0.0
        else:
            shipping_fee = 0.0 if subtotal >= 15000.0 else 999.0
            cod_fee = 99.0 if payment_method == "Cash" else 0.0

        total_amount = round(subtotal + shipping_fee + cod_fee, 2)
        remaining_on_delivery = 0.0
        cod_advance_percent = 0.0
        if payment_method == "Cash":
            cod_advance_percent = _cod_advance_percent()
            if cod_advance_percent > 0:
                advance = round(total_amount * (cod_advance_percent / 100.0), 2)
                if advance < 1:
                    advance = 1.0
                if advance > total_amount:
                    advance = total_amount
                remaining_on_delivery = round(max(0.0, total_amount - advance), 2)
                final_payable = advance
            else:
                final_payable = total_amount
        else:
            final_payable = round(booking_amount if (is_booking and 0 < booking_amount < total_amount) else total_amount, 2)
        if final_payable <= 0:
            return jsonify({"success": False, "error": "Order total is zero. Please add products to your cart and try again."}), 400

        # Assign default employee (Manager)
        emp = db.query_one("SELECT employee_id FROM employee ORDER BY employee_id ASC LIMIT 1")
        employee_id = emp["employee_id"] if emp else 1

        order_date = datetime.date.today().isoformat()
        required_date = (datetime.date.today() + datetime.timedelta(days=7)).isoformat()

        # Create Order
        order_id = db.execute_insert("""
            INSERT INTO orders (customer_id, employee_id, order_date, required_date, order_status, total_amount)
            VALUES (?, ?, ?, ?, 'Confirmed', ?)
        """, (customer_id, employee_id, order_date, required_date, total_amount))

        # Insert Order Items & decrement inventory
        for pi in processed_items:
            db.execute_insert("""
                INSERT INTO order_item (order_id, product_id, quantity, unit_price, discount, total_price)
                VALUES (?, ?, ?, ?, 0.00, ?)
            """, (order_id, pi["product_id"], pi["quantity"], pi["unit_price"], pi["total_price"]))

            db.execute_update("""
                UPDATE product 
                SET stock_quantity = CASE WHEN stock_quantity >= ? THEN stock_quantity - ? ELSE 0 END 
                WHERE product_id = ?
            """, (pi["quantity"], pi["quantity"], pi["product_id"]))

        # Create Payment Record with uniqueness safeguard
        custom_txn = (data.get("transaction_id") or "").strip()
        if custom_txn:
            existing_txn = db.query_one("SELECT payment_id FROM payment WHERE transaction_id = ?", (custom_txn,))
            if existing_txn:
                txn_id = f"{custom_txn}_{uuid.uuid4().hex[:6].upper()}"
            else:
                txn_id = custom_txn
        else:
            txn_id = f"TXN_{uuid.uuid4().hex[:10].upper()}"

        if payment_method == "Cash" and remaining_on_delivery > 0:
            p_status = "Advance Paid"
        elif payment_method == "Cash":
            p_status = "Pending"
        elif payment_method in ("UPI", "Credit Card", "Debit Card", "Net Banking") and data.get("transaction_id"):
            p_status = "Completed"
        else:
            p_status = "Completed"

        db.execute_insert("""
            INSERT INTO payment (order_id, amount, payment_date, payment_method, payment_status, transaction_id)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (order_id, final_payable, order_date, payment_method, p_status, txn_id))

        resp = jsonify({
            "success": True,
            "message": "Order placed successfully!",
            "order_id": order_id,
            "total_amount": total_amount,
            "payable_now": final_payable,
            "remaining_on_delivery": remaining_on_delivery,
            "cod_advance_percent": cod_advance_percent,
            "is_booking": is_booking,
            "transaction_id": txn_id,
            "estimated_delivery": required_date
        })
        return _attach_login_cookie(resp, customer_id)
    except Exception as e:
        print(f"Error in place_order: {e}")
        db.close_scoped(err=e)
        return jsonify({"success": False, "error": f"Order processing failed: {str(e)}"}), 500


# -------------------------------------------------------------
# Razorpay Payment Gateway Integration API
# -------------------------------------------------------------

@app.route("/api/razorpay/create-order", methods=["POST"])
def razorpay_create_order():
    data = request.get_json() or {}
    amount = float(data.get("amount") or 0.0)
    currency = data.get("currency", "INR")
    receipt = data.get("receipt", f"rcpt_{uuid.uuid4().hex[:8]}")

    if amount <= 0:
        return jsonify({"success": False, "error": "Invalid order amount"}), 400

    amount_paise = int(round(amount * 100))

    # Check for Razorpay credentials from environment or website_settings
    key_id = os.environ.get("RAZORPAY_KEY_ID")
    key_secret = os.environ.get("RAZORPAY_KEY_SECRET")

    if not key_id:
        setting = db.query_one("SELECT setting_value FROM website_settings WHERE setting_key = 'razorpay_config'")
        if setting:
            try:
                cfg = json.loads(setting["setting_value"])
                key_id = cfg.get("key_id")
                key_secret = cfg.get("key_secret")
            except Exception:
                pass

    mock_order_id = f"order_{uuid.uuid4().hex[:14]}"

    # If active API keys are configured, call Razorpay Orders API
    if key_id and key_secret and (key_id.startswith("rzp_test_") or key_id.startswith("rzp_live_")):
        import urllib.request
        import base64
        try:
            req_url = "https://api.razorpay.com/v1/orders"
            payload = json.dumps({
                "amount": amount_paise,
                "currency": currency,
                "receipt": receipt,
                "payment_capture": 1
            }).encode("utf-8")
            
            auth_str = base64.b64encode(f"{key_id}:{key_secret}".encode("utf-8")).decode("utf-8")
            req = urllib.request.Request(req_url, data=payload, headers={
                "Content-Type": "application/json",
                "Authorization": f"Basic {auth_str}"
            })
            with urllib.request.urlopen(req, timeout=10) as resp:
                order_data = json.loads(resp.read().decode())
                return jsonify({"success": True, "order": order_data, "key_id": key_id})
        except Exception as e:
            print(f"Razorpay API call failed: {e}. Falling back to standard mode.")

    # Standard sandbox response
    return jsonify({
        "success": True,
        "order": {
            "id": mock_order_id,
            "amount": amount_paise,
            "currency": currency,
            "receipt": receipt,
            "status": "created"
        },
        "key_id": key_id or "rzp_test_placeholder"
    })


@app.route("/api/razorpay/verify-payment", methods=["POST"])
def razorpay_verify_payment():
    data = request.get_json() or {}
    razorpay_order_id = data.get("razorpay_order_id", "")
    razorpay_payment_id = data.get("razorpay_payment_id", "")
    razorpay_signature = data.get("razorpay_signature", "")

    key_secret = os.environ.get("RAZORPAY_KEY_SECRET", "")

    if key_secret and razorpay_order_id and razorpay_signature:
        generated_signature = hmac.new(
            key_secret.encode("utf-8"),
            f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8"),
            hashlib.sha256
        ).hexdigest()

        if generated_signature != razorpay_signature:
            return jsonify({"success": False, "error": "Signature verification failed."}), 400

    return jsonify({
        "success": True,
        "verified": True,
        "transaction_id": razorpay_payment_id or f"pay_{uuid.uuid4().hex[:12]}"
    })


@app.route("/api/razorpay/webhook", methods=["POST"])
def razorpay_webhook():
    payload = request.get_data()
    secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "")
    signature = request.headers.get("X-Razorpay-Signature", "")

    if secret and signature:
        expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
        if expected != signature:
            return jsonify({"error": "Invalid signature"}), 400

    return jsonify({"status": "ok"}), 200


@app.route("/api/orders/<int:order_id>", methods=["GET"])
def get_order_receipt(order_id):
    sql = """
        SELECT o.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
               c.address AS customer_address, c.city AS customer_city, c.state AS customer_state, c.pincode AS customer_pincode,
               p.payment_id, p.payment_method, p.payment_status, p.transaction_id, p.payment_date,
               e.name AS managed_by_name
        FROM orders o
        JOIN customer c ON c.customer_id = o.customer_id
        LEFT JOIN employee e ON e.employee_id = o.employee_id
        LEFT JOIN payment p ON p.order_id = o.order_id
        WHERE o.order_id = ?
    """
    order = db.query_one(sql, (order_id,))
    if not order:
        return jsonify({"success": False, "error": "Order not found"}), 404

    item_sql = """
        SELECT oi.*, pr.product_name, pr.image_url, pr.unit
        FROM order_item oi
        JOIN product pr ON pr.product_id = oi.product_id
        WHERE oi.order_id = ?
    """
    order["items"] = db.query_all(item_sql, (order_id,))

    return jsonify({"success": True, "order": order})


# -------------------------------------------------------------
# Contact & Showroom Locations API
# -------------------------------------------------------------

@app.route("/api/contact/departments", methods=["GET"])
def get_departments():
    depts = db.query_all("SELECT * FROM department ORDER BY department_id ASC")
    return jsonify({"success": True, "departments": depts})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"Starting Furniture E-Commerce Server on http://127.0.0.1:{port} ...")
    app.run(host="127.0.0.1", port=port, debug=False)
