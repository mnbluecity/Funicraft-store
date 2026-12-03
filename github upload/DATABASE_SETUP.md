# PostgreSQL Cloud Database Setup & Schema Reference

FurniCraft uses a relational architecture designed for 100% compatibility across **PostgreSQL 14+** (Neon, Supabase, Vercel Postgres, AWS RDS) and **SQLite 3** (local development).

---

## 🗄️ Database Tables Overview

| Table Name | Primary Key | Description | Record Count in Seed |
| :--- | :--- | :--- | :--- |
| `department` | `department_id` | Corporate showroom & warehouse divisions | 5 |
| `category` | `category_id` | Furniture categories (Living Room, Bedroom, etc.) | 8 |
| `customer` | `customer_id` | Registered customer directory & addresses | 7 |
| `supplier` | `supplier_id` | Hardwood & raw material supply partners | 4 |
| `employee` | `employee_id` | Staff members managing orders & showrooms | 5 |
| `product` | `product_id` | Complete furniture catalog, prices, costs, stock | 30 |
| `orders` | `order_id` | Customer purchase orders & fulfillment statuses | 10 |
| `order_item` | `order_item_id` | Line items for each order with quantities & prices | 13 |
| `supplier_product` | `supplier_product_id`| Supplier stock availability and lead times | 13 |
| `payment` | `payment_id` | Financial transactions (UPI, COD, Card, Booking) | 10 |
| `customer_review` | `review_id` | Customer product ratings (1–5) and reviews | 5 |
| `admin_user` | `admin_id` | Secure admin credentials & role management | 1 |
| `admin_activity_log`| `log_id` | Complete audit trail with admin ID and IP logging | 35 |
| `website_settings` | `setting_key` | JSON configurations (Branding, Hero, Theme, etc.) | 9 |
| `shipping_rate` | `rate_id` | State-wise delivery matrix across 36 states/UTs | 36 |
| `business_expense` | `expense_id` | Overhead tracking (Rent, Wood, Freight, Ads) | 5 |
| `website_policy` | `policy_id` | Live customer policy texts (Store, Refund, Privacy) | 5 |
| `media_storage` | `media_id` | Serverless persistent image & video storage | Dynamic |

---

## 🔍 Database Views

1. **`vw_product_catalog`**: Joins `product` and `category` to provide complete product metadata with category image and name.
2. **`vw_order_summary`**: Joins `orders`, `customer`, `employee`, and `payment` to present consolidated order history with customer contact details and transaction statuses.

---

## 🛠️ Step-by-Step PostgreSQL Provisioning

### Method 1: Using the Automated Migration Tool (Recommended)

1. Provision a free PostgreSQL database on [Neon.tech](https://neon.tech) or [Supabase.com](https://supabase.com).
2. Copy your PostgreSQL connection string.
3. In your terminal:
   ```bash
   python scripts/migrate_database.py --url "YOUR_POSTGRESQL_CONNECTION_STRING"
   ```
4. The script creates all tables, foreign keys, views, inserts all seed data, and verifies counts.

---

### Method 2: Manual SQL Script Execution via Neon / Supabase SQL Editor

If you prefer applying the SQL directly through your database web dashboard:

1. Open your Neon or Supabase **SQL Editor**.
2. Copy the contents of `migrations/schema_postgresql.sql` and click **Run**.
3. Copy the contents of `migrations/seed_data.sql` and click **Run**.
4. Verify by running:
   ```sql
   SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';
   ```

---

## 🔒 Security & Performance Considerations

- **Connection Pooling**: PostgreSQL connection strings should use pooling when deployed on serverless functions.
  - In Neon, use the **Pooled connection string** (port 6543 or `ep-...-pooler...`).
  - In Supabase, use the **Transaction / Session Pooler** URL (port 6543 or 5432).
- **SSL Enforcement**: All cloud connections require `?sslmode=require` appended to the URL.
- **Foreign Key Constraints**: All relational tables enforce cascading deletes on dependent child records (`ON DELETE CASCADE` for order items, reviews, supplier products) and restrict deletion on referenced core entities (`ON DELETE RESTRICT` for categories, customers).
