# FurniCraft - Production Furniture E-Commerce Platform

A full-stack, enterprise-grade furniture e-commerce website and integrated administration dashboard built with **Python Flask**, **PostgreSQL** (with local SQLite fallback), and a modern, responsive HTML5/CSS3/Vanilla JavaScript architecture.

Optimized for **zero-maintenance serverless deployment on Vercel** and direct version control on **GitHub**.

---

## 🌟 Key Architecture & Features

### 🛒 Customer Storefront
- **Responsive Layout**: Validated across 14 standard viewports (320px ultra-compact phones up to 2560px 4K displays) with 0px horizontal overflow.
- **Product Catalogue**: Real-time category filtering, price range sliders, in-stock toggles, sorting (price, bestselling, newest, customer rating), and mobile off-canvas filter drawer.
- **Shopping Cart & Wishlist**: LocalStorage-synced cart with dynamic subtotal calculations, free shipping threshold indicators, and instant badge updates.
- **Wholesale & Retail Checkout**: Support for retail orders and wholesale bulk inquiries with mandatory WhatsApp phone verification.
- **Flexible Payments**:
  - **UPI QR Code & UPI ID**: Editable store QR code with dynamic scanning across PhonePe, Google Pay, Paytm, and BHIM.
  - **Cash on Delivery (COD)**: Configurable convenience fee with state-wise rules.
  - **Booking / Advance Payment**: Deposit percentage or fixed token amount with remaining balance due upon delivery.
  - **Razorpay Integration**: Full online card/UPI/net-banking processing with HMAC SHA256 server-side signature verification.
- **State-Wise Shipping Matrix**: Fully customized delivery rates across all 28 Indian States and 8 Union Territories with universal free delivery thresholds.
- **Customer Portal**: Account registration, password hashing, active order status tracking, and printable invoice receipts.
- **Store Policies**: Dynamic customer-facing policy pages (`/store-policy`, `/terms-of-service`, `/refund-policy`, `/shipping-policy`, `/privacy-policy`) managed live from the Admin Panel.

### 🛡️ Master Administration Suite (`/admin`)
- **Executive Dashboard**: Real-time sales revenue, gross/net profit & loss, order fulfillment counters, low-stock warnings, and period filters (Today, 7 Days, Month, All Time).
- **Product & Category Catalogue**: Add, edit, delete products with multi-image gallery support, purchase cost tracking, stock adjustments, and CSV import/export.
- **Order Lifecycle Management**: Transition order status (`Pending` -> `Confirmed` -> `Processing` -> `Shipped` -> `Delivered` -> `Cancelled`).
- **Store Customizer**:
  - **Identity & Logo**: Live website title, brand emblem, and custom logo upload.
  - **Hero Banner**: Image or HTML5 auto-looping MP4 video banner with custom call-to-actions.
  - **Theme & Colors**: Real-time primary yellow, hover, background, and dark accents.
  - **About Us & Contact**: Editable showroom address, customer care hotline, email, and social media handles.
  - **App Download Badges**: Google Play & Apple App Store download badges in footer.
- **State Logistics Manager**: State-by-state delivery charges, COD fees, and disable/enable delivery toggles.
- **Financial Reports**: Exportable CSV P&L summaries and product margin analyses.
- **Auditing & Security**: Comprehensive admin activity log with IP tracking and brute-force rate limiting.

---

## 📁 Repository Directory Structure

```
Furniture-Store-Production/
├── .env.example              # Production environment variables template
├── .gitignore                # Clean git exclusion rules
├── README.md                 # Project overview & quickstart
├── DEPLOYMENT_GUIDE.md       # Step-by-step Vercel & GitHub deployment guide
├── DATABASE_SETUP.md         # PostgreSQL migration & cloud database instructions
├── API_DOCUMENTATION.md      # Complete REST API reference
├── SECURITY_CHECKLIST.md     # Production security and audit standards
├── requirements.txt          # Python dependencies
├── vercel.json               # Vercel serverless build & routing configuration
├── run_server.py             # Local development server launcher
│
├── api/
│   └── index.py              # Vercel serverless WSGI entry point
│
├── backend/
│   ├── app.py                # Main Flask application & customer APIs
│   ├── admin_api.py          # Admin panel APIs & authentication
│   ├── db.py                 # Dual PostgreSQL/SQLite database engine
│   └── storage.py            # Persistent cloud media storage adapter
│
├── frontend/
│   ├── index.html            # Customer storefront homepage
│   ├── admin/                # Admin Panel UI & login
│   ├── assets/               # CSS, JavaScript, icons & media
│   └── pages/                # Storefront subpages (Shop, Cart, Checkout, etc.)
│
├── migrations/
│   ├── schema_postgresql.sql # PostgreSQL DDL with tables, constraints & views
│   └── seed_data.sql         # Seed data preserving all 17 tables
│
└── scripts/
    ├── migrate_database.py   # Automated SQLite-to-PostgreSQL migration tool
    └── deployment_checks.py  # Pre-flight deployment verification tool
```

---

## 🚀 Quickstart: Local Development

### 1. Prerequisites
- Python 3.10, 3.11, or 3.12 installed.

### 2. Setup
```bash
# Clone or navigate to the directory
cd Furniture-Store-Production

# Install dependencies
pip install -r requirements.txt

# Run the local server
python run_server.py
```

Open your browser:
- **Customer Storefront**: `http://127.0.0.1:5000/`
- **Admin Panel**: `http://127.0.0.1:5000/admin/`
  - **Username**: `admin`
  - **Password**: `AdminPassword@2026` (or `admin123`)

---

## ☁️ Production Deployment (Vercel + GitHub)

For complete step-by-step deployment instructions, refer to **[DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)** and **[DATABASE_SETUP.md](DATABASE_SETUP.md)**.
