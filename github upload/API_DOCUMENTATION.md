# FurniCraft REST API Documentation

Complete reference of public storefront endpoints and authenticated administration endpoints.

---

## 🌐 Public Storefront APIs

### 1. Diagnostic Health Check
- **Endpoint**: `GET /api/health`
- **Description**: Returns database engine, connectivity status, serverless status, and environment.
- **Response**:
```json
{
  "status": "online",
  "app_name": "FurniCraft Furniture E-Commerce",
  "version": "2.5.0-production",
  "database": {
    "status": "healthy",
    "engine": "PostgreSQL",
    "connected": true,
    "counts": { "categories": 8, "products": 30 }
  }
}
```

---

### 2. Products API
- **Endpoint**: `GET /api/products`
- **Query Parameters**:
  - `category` (string or int): Filter by category name or ID
  - `q` (string): Search term in title or description
  - `min_price` (float): Minimum price filter
  - `max_price` (float): Maximum price filter
  - `in_stock` (1/true): Filter only available stock
  - `sort` (string): `default`, `price_asc`, `price_desc`, `bestseller`, `newest`, `rating`
  - `page` (int): Page number (default: 1)
  - `limit` (int): Items per page (default: 20)
- **Response**:
```json
{
  "success": true,
  "total": 30,
  "page": 1,
  "limit": 20,
  "pages": 2,
  "products": [
    {
      "product_id": 1,
      "product_name": "Royal Teak Wood King Bed",
      "price": 42999.00,
      "original_price": 54999.00,
      "stock_quantity": 8,
      "rating": 4.9,
      "category_name": "Bedroom",
      "image_url": "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80"
    }
  ]
}
```

- **Endpoint**: `GET /api/products/<int:product_id>`
- **Description**: Returns full product specifications, customer reviews, and related products.

---

### 3. Categories API
- **Endpoint**: `GET /api/categories`
- **Description**: Returns all 8 categories with live product count badges.

---

### 4. State Shipping Calculation API
- **Endpoint**: `POST /api/shipping/calculate`
- **Payload**:
```json
{
  "state": "Maharashtra",
  "subtotal": 18500.00,
  "payment_method": "UPI"
}
```
- **Response**:
```json
{
  "success": true,
  "state_name": "Maharashtra",
  "is_deliverable": true,
  "shipping_charge": 0.0,
  "cod_charge": 0.0,
  "free_shipping": true,
  "total_shipping": 0.0
}
```

---

### 5. Order Placement API
- **Endpoint**: `POST /api/orders/place`
- **Payload**:
```json
{
  "items": [
    { "product_id": 1, "quantity": 1 }
  ],
  "customer": {
    "name": "Rajesh Sharma",
    "phone": "+91 98765 43210",
    "email": "rajesh@example.com",
    "address": "Flat 402, Green Valley Apartments",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pincode": "400001"
  },
  "payment_method": "UPI",
  "is_booking": false,
  "transaction_id": "UPI_REF_987654"
}
```
- **Response**:
```json
{
  "success": true,
  "message": "Order placed successfully!",
  "order_id": 11,
  "total_amount": 42999.00,
  "payable_now": 42999.00,
  "transaction_id": "UPI_REF_987654"
}
```

---

### 6. Public Policy Management API
- **Endpoint**: `GET /api/policies`
- **Description**: Returns all published website policies (`store-policy`, `terms-of-service`, `refund-policy`, `shipping-policy`, `privacy-policy`).
- **Endpoint**: `GET /api/policies/<policy_key>`

---

## 🔒 Administration APIs (`/api/admin`)

*All administrative endpoints require an active administrator session.*

### 1. Authentication
- **`POST /api/admin/auth/login`**: Authenticates admin user with rate limiting.
- **`GET /api/admin/auth/me`**: Returns current authenticated admin profile.
- **`POST /api/admin/auth/logout`**: Terminates admin session.

### 2. Business Overview
- **`GET /api/admin/dashboard/overview?period=this_month`**: Real-time sales, gross profit, orders breakdown, low stock alerts, and top products.

### 3. Products & Catalogue
- **`GET /api/admin/products`**: Product catalogue with pagination and category search.
- **`POST /api/admin/products`**: Creates new furniture item.
- **`PUT /api/admin/products/<id>`**: Updates existing product specifications, images, and prices.
- **`DELETE /api/admin/products/<id>`**: Deletes product from database.
- **`POST /api/admin/products/bulk-upload`**: Imports products from CSV file.
- **`GET /api/admin/products/export-csv`**: Downloads CSV export of catalogue.

### 4. Orders Management
- **`GET /api/admin/orders`**: Lists orders with customer details and payment statuses.
- **`PUT /api/admin/orders/<id>/status`**: Transitions order fulfillment status (`Pending`, `Confirmed`, `Processing`, `Shipped`, `Delivered`, `Cancelled`).

### 5. Media & Image Uploads
- **`POST /api/admin/upload`**: Multipart file upload. Saves to Cloudinary, AWS S3, or database storage and returns public URL.
