import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)
sys.path.insert(0, os.path.join(BASE_DIR, "backend"))

from backend.app import app
import backend.db as db

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    health = db.health_check()
    print("=" * 60)
    print("  FURNICRAFT PREMIUM FURNITURE E-COMMERCE (PRODUCTION)")
    print(f"  Database Engine: {health.get('engine', 'Unknown')}")
    print(f"  Database Status: {health.get('status', 'Unknown')}")
    print(f"  Local Storefront: http://127.0.0.1:{port}/")
    print(f"  Admin Panel:      http://127.0.0.1:{port}/admin/")
    print("=" * 60)
    app.run(host="0.0.0.0", port=port, debug=False)
