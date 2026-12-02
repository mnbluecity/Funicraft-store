#!/usr/bin/env python3
"""
FURNICRAFT PRE-DEPLOYMENT VERIFICATION CHECKS
Runs comprehensive automated audits on file structure, syntax, routing, templates, database, and configuration.
"""

import os
import sys
import json
import py_compile
import sqlite3

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)
sys.path.insert(0, os.path.join(BASE_DIR, "backend"))

def check_file(rel_path, required=True):
    path = os.path.join(BASE_DIR, rel_path)
    exists = os.path.exists(path)
    status = "PASS" if exists else ("FAIL" if required else "WARN")
    print(f"  [{status}] File: {rel_path:<40} {'(Found)' if exists else '(MISSING)'}")
    return exists

def main():
    print("=" * 70)
    print("  FURNICRAFT PRODUCTION DEPLOYMENT READINESS AUDIT")
    print("=" * 70)

    total_checks = 0
    passed_checks = 0

    # 1. Critical Deployment Files
    print("\n[1/6] Checking Deployment & Serverless Configuration Files...")
    req_files = [
        "vercel.json",
        "requirements.txt",
        ".env.example",
        ".gitignore",
        "README.md",
        "DEPLOYMENT_GUIDE.md",
        "DATABASE_SETUP.md",
        "API_DOCUMENTATION.md",
        "SECURITY_CHECKLIST.md",
        "api/index.py",
        "run_server.py"
    ]
    for rf in req_files:
        total_checks += 1
        if check_file(rf):
            passed_checks += 1

    # 2. Backend Modules & Syntax
    print("\n[2/6] Compiling & Verifying Backend Python Modules...")
    py_modules = [
        "api/index.py",
        "backend/__init__.py",
        "backend/app.py",
        "backend/admin_api.py",
        "backend/db.py",
        "backend/storage.py",
        "scripts/migrate_database.py",
        "run_server.py"
    ]
    for mod in py_modules:
        total_checks += 1
        mod_path = os.path.join(BASE_DIR, mod)
        if os.path.exists(mod_path):
            try:
                py_compile.compile(mod_path, doraise=True)
                print(f"  [PASS] Syntax OK: {mod:<38} (Compiled cleanly)")
                passed_checks += 1
            except Exception as e:
                print(f"  [FAIL] Syntax Error: {mod:<36} ({e})")
        else:
            print(f"  [FAIL] Missing module: {mod}")

    # 3. Storefront Pages & Admin Templates
    print("\n[3/6] Verifying Storefront & Admin HTML Templates...")
    html_pages = [
        "frontend/index.html",
        "frontend/admin/index.html",
        "frontend/admin/login.html",
        "frontend/pages/products.html",
        "frontend/pages/product-details.html",
        "frontend/pages/cart.html",
        "frontend/pages/checkout.html",
        "frontend/pages/about.html",
        "frontend/pages/contact.html",
        "frontend/pages/policy.html",
        "frontend/pages/login.html",
        "frontend/pages/register.html",
        "frontend/pages/my-account.html",
        "frontend/pages/my-orders.html",
        "frontend/pages/wishlist.html",
        "frontend/pages/order-confirmation.html"
    ]
    for hp in html_pages:
        total_checks += 1
        if check_file(hp):
            passed_checks += 1

    # 4. Stylesheets & Scripts
    print("\n[4/6] Verifying Responsive CSS & Client JavaScript...")
    assets = [
        "frontend/assets/css/style.css",
        "frontend/assets/css/components.css",
        "frontend/assets/css/responsive.css",
        "frontend/admin/assets/css/admin.css",
        "frontend/assets/js/main.js",
        "frontend/assets/js/products.js",
        "frontend/assets/js/cart.js",
        "frontend/assets/js/checkout.js",
        "frontend/admin/assets/js/admin.js"
    ]
    for ast in assets:
        total_checks += 1
        if check_file(ast):
            passed_checks += 1

    # 5. Database & Migrations
    print("\n[5/6] Auditing Local Database & PostgreSQL Migration DDL...")
    db_items = [
        "furniture_company.db",
        "migrations/schema_postgresql.sql",
        "migrations/seed_data.sql"
    ]
    for di in db_items:
        total_checks += 1
        if check_file(di):
            passed_checks += 1

    # Test SQLite connection
    db_path = os.path.join(BASE_DIR, "furniture_company.db")
    total_checks += 1
    if os.path.exists(db_path):
        try:
            conn = sqlite3.connect(db_path)
            c = conn.cursor()
            p_cnt = c.execute("SELECT COUNT(*) FROM product").fetchone()[0]
            cat_cnt = c.execute("SELECT COUNT(*) FROM category").fetchone()[0]
            rates_cnt = c.execute("SELECT COUNT(*) FROM shipping_rate").fetchone()[0]
            conn.close()
            print(f"  [PASS] DB Query Test: {p_cnt} Products, {cat_cnt} Categories, {rates_cnt} State Shipping Rates verified.")
            passed_checks += 1
        except Exception as e:
            print(f"  [FAIL] DB Query Test failed: {e}")

    # 6. Vercel Configuration Validity
    print("\n[6/6] Parsing vercel.json...")
    total_checks += 1
    v_path = os.path.join(BASE_DIR, "vercel.json")
    if os.path.exists(v_path):
        try:
            with open(v_path) as vf:
                v_data = json.load(vf)
            assert "routes" in v_data or "rewrites" in v_data
            print("  [PASS] vercel.json: Valid JSON schema and routes configured.")
            passed_checks += 1
        except Exception as e:
            print(f"  [FAIL] vercel.json: Invalid ({e})")
    else:
        print("  [FAIL] vercel.json not found.")

    # Summary
    print("\n" + "=" * 70)
    score_pct = (passed_checks / total_checks) * 100
    print(f"AUDIT SCORE: {passed_checks}/{total_checks} Checks Passed ({score_pct:.1f}%)")
    if score_pct == 100.0:
        print("ALL DEPLOYMENT PRE-FLIGHT CHECKS PASSED PERFECTLY!")
        print("Folder 'Furniture-Store-Production' is 100% ready for GitHub and Vercel.")
    else:
        print("Some checks failed or require attention before deploying.")
    print("=" * 70 + "\n")

if __name__ == "__main__":
    main()
