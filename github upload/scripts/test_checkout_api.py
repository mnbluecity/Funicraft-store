import os
import sys
import json

# Ensure backend can be imported
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)
sys.path.insert(0, os.path.join(BASE_DIR, "backend"))

def test_app_endpoints(db_label):
    print(f"\n==================================================")
    print(f" TESTING CHECKOUT FLOW WITH: {db_label}")
    print(f"==================================================")

    # Re-import to pick up any environment variables
    import importlib
    import backend.db as db_module
    importlib.reload(db_module)
    import backend.app as app_module
    importlib.reload(app_module)

    app = app_module.app
    client = app.test_client()

    # 1. Test Health Check
    health_res = client.get("/api/health")
    print(f"1. Health Check: HTTP {health_res.status_code}")
    health_data = health_res.get_json()
    print(f"   Response: engine={health_data.get('database', {}).get('engine')}, connected={health_data.get('database', {}).get('connected')}")
    assert health_res.status_code == 200

    # 2. Test Cart Verification (/api/cart/verify)
    cart_payload = {
        "items": [
            {"product_id": 1, "quantity": 1},
            {"product_id": 2, "quantity": 2}
        ]
    }
    verify_res = client.post("/api/cart/verify", json=cart_payload)
    print(f"\n2. POST /api/cart/verify: HTTP {verify_res.status_code}")
    verify_data = verify_res.get_json()
    print(f"   Subtotal: {verify_data.get('subtotal')}")
    print(f"   Shipping: {verify_data.get('shipping')}")
    print(f"   Discount: {verify_data.get('discount')}")
    print(f"   Total:    {verify_data.get('total')}")
    print(f"   Items returned: {len(verify_data.get('items', []))}")
    assert verify_res.status_code == 200
    assert verify_data.get("success") is True
    assert verify_data.get("subtotal") > 0
    assert len(verify_data.get("items")) == 2

    # 3. Test Order Placement (/api/orders)
    order_payload = {
        "customer": {
            "name": "Nitesh Sharma",
            "email": "nitesh.test@example.com",
            "phone": "9876543210",
            "address": "Flat 402, Green Valley Apartments",
            "city": "Mumbai",
            "state": "Maharashtra",
            "pincode": "400001"
        },
        "items": [
            {"product_id": 1, "quantity": 1}
        ],
        "payment_method": "UPI",
        "transaction_id": "TEST_TXN_VERIFICATION_123"
    }
    order_res = client.post("/api/orders", json=order_payload)
    print(f"\n3. POST /api/orders: HTTP {order_res.status_code}")
    order_data = order_res.get_json()
    print(f"   Order Success: {order_data.get('success')}")
    print(f"   Order ID: {order_data.get('order_id')}")
    print(f"   Total Amount: {order_data.get('total_amount')}")
    print(f"   Payable Now: {order_data.get('payable_now')}")
    print(f"   Txn ID: {order_data.get('transaction_id')}")
    assert order_res.status_code == 200
    assert order_data.get("success") is True
    assert order_data.get("order_id") is not None

    # 4. Test Dual Route (/api/orders/place)
    order_res2 = client.post("/api/orders/place", json=order_payload)
    print(f"\n4. POST /api/orders/place (Dual Route): HTTP {order_res2.status_code}")
    order_data2 = order_res2.get_json()
    assert order_res2.status_code == 200
    assert order_data2.get("success") is True

    # 5. Test Empty Cart Validation
    empty_res = client.post("/api/orders", json={"items": []})
    print(f"\n5. POST /api/orders (Empty Cart): HTTP {empty_res.status_code}")
    empty_data = empty_res.get_json()
    print(f"   Error Message: {empty_data.get('error')}")
    assert empty_res.status_code == 400
    assert empty_data.get("success") is False

    print(f"\n>>> ALL TESTS PASSED FOR {db_label}! <<<\n")

if __name__ == "__main__":
    # Test 1: SQLite (Local)
    os.environ.pop("DATABASE_URL", None)
    test_app_endpoints("SQLite (Local)")

    # Test 2: Neon PostgreSQL (optional — set DATABASE_URL in the environment)
    neon_url = os.environ.get("DATABASE_URL", "").strip()
    if neon_url:
        test_app_endpoints("Neon PostgreSQL (Production Cloud)")
    else:
        print("Skipping Neon test (DATABASE_URL not set).")
