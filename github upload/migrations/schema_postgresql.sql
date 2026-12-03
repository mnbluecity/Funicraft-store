-- ============================================================
-- FURNICRAFT PRODUCTION POSTGRESQL SCHEMA
-- Compatible with Neon, Supabase, Vercel Postgres, AWS RDS
-- ============================================================

-- Drop views if existing
DROP VIEW IF EXISTS vw_order_summary CASCADE;
DROP VIEW IF EXISTS vw_product_catalog CASCADE;

-- 1. Departments
CREATE TABLE IF NOT EXISTS department (
    department_id   SERIAL PRIMARY KEY,
    department_name VARCHAR(100) NOT NULL,
    location        VARCHAR(150) NOT NULL
);

-- 2. Categories
CREATE TABLE IF NOT EXISTS category (
    category_id   SERIAL PRIMARY KEY,
    category_name VARCHAR(100) NOT NULL UNIQUE,
    description   TEXT,
    image_url     VARCHAR(255),
    icon          VARCHAR(50)
);

-- 3. Customers
CREATE TABLE IF NOT EXISTS customer (
    customer_id       SERIAL PRIMARY KEY,
    name              VARCHAR(120) NOT NULL,
    phone             VARCHAR(20)  NOT NULL,
    email             VARCHAR(120) NOT NULL UNIQUE,
    address           VARCHAR(255) NOT NULL,
    city              VARCHAR(80)  NOT NULL,
    state             VARCHAR(80)  NOT NULL,
    pincode           VARCHAR(10)  NOT NULL,
    password_hash     VARCHAR(255) DEFAULT 'password123',
    registration_date DATE         NOT NULL DEFAULT CURRENT_DATE
);

-- 4. Suppliers
CREATE TABLE IF NOT EXISTS supplier (
    supplier_id    SERIAL PRIMARY KEY,
    supplier_name  VARCHAR(150) NOT NULL,
    contact_person VARCHAR(120) NOT NULL,
    phone          VARCHAR(20)  NOT NULL,
    email          VARCHAR(120) NOT NULL UNIQUE,
    address        VARCHAR(255) NOT NULL,
    city           VARCHAR(80)  NOT NULL,
    state          VARCHAR(80)  NOT NULL,
    pincode        VARCHAR(10)  NOT NULL
);

-- 5. Employees
CREATE TABLE IF NOT EXISTS employee (
    employee_id   SERIAL PRIMARY KEY,
    name          VARCHAR(120)   NOT NULL,
    designation   VARCHAR(80)    NOT NULL,
    phone         VARCHAR(20)    NOT NULL,
    email         VARCHAR(120)   NOT NULL UNIQUE,
    hire_date     DATE           NOT NULL,
    salary        DECIMAL(12,2)  NOT NULL CHECK (salary > 0),
    department_id INT            NOT NULL REFERENCES department(department_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- 6. Products
CREATE TABLE IF NOT EXISTS product (
    product_id          SERIAL PRIMARY KEY,
    product_name        VARCHAR(150)  NOT NULL,
    description         TEXT,
    price               DECIMAL(10,2) NOT NULL CHECK (price >= 0),
    original_price      DECIMAL(10,2),
    purchase_cost       DECIMAL(10,2) DEFAULT NULL,
    category_id         INT           NOT NULL REFERENCES category(category_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    stock_quantity      INT           NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    unit                VARCHAR(30)   NOT NULL DEFAULT 'Piece',
    image_url           VARCHAR(255),
    secondary_image_url VARCHAR(255),
    rating              DECIMAL(2,1)  DEFAULT 4.5,
    review_count        INT           DEFAULT 10,
    material            VARCHAR(100)  DEFAULT 'Solid Wood',
    color               VARCHAR(80)   DEFAULT 'Natural Brown',
    dimensions          VARCHAR(100)  DEFAULT 'Standard',
    is_featured         INT           DEFAULT 0,
    is_bestseller       INT           DEFAULT 0,
    is_new              INT           DEFAULT 0
);

-- 7. Orders
CREATE TABLE IF NOT EXISTS orders (
    order_id      SERIAL PRIMARY KEY,
    customer_id   INT           NOT NULL REFERENCES customer(customer_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    employee_id   INT           NOT NULL REFERENCES employee(employee_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    order_date    DATE          NOT NULL DEFAULT CURRENT_DATE,
    required_date DATE          NOT NULL,
    order_status  VARCHAR(30)   NOT NULL DEFAULT 'Pending',
    total_amount  DECIMAL(12,2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0)
);

-- 8. Order Items
CREATE TABLE IF NOT EXISTS order_item (
    order_item_id SERIAL PRIMARY KEY,
    order_id      INT           NOT NULL REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id    INT           NOT NULL REFERENCES product(product_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    quantity      INT           NOT NULL CHECK (quantity > 0),
    unit_price    DECIMAL(10,2) NOT NULL CHECK (unit_price >= 0),
    discount      DECIMAL(10,2) NOT NULL DEFAULT 0.00 CHECK (discount >= 0),
    total_price   DECIMAL(10,2) NOT NULL CHECK (total_price >= 0)
);

-- 9. Supplier Products
CREATE TABLE IF NOT EXISTS supplier_product (
    supplier_product_id SERIAL PRIMARY KEY,
    supplier_id         INT           NOT NULL REFERENCES supplier(supplier_id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id          INT           NOT NULL REFERENCES product(product_id) ON UPDATE CASCADE ON DELETE CASCADE,
    supply_price        DECIMAL(10,2) NOT NULL CHECK (supply_price >= 0),
    available_quantity  INT           NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
    lead_time           INT           NOT NULL CHECK (lead_time >= 0),
    CONSTRAINT uq_supplier_product UNIQUE (supplier_id, product_id)
);

-- 10. Payments
CREATE TABLE IF NOT EXISTS payment (
    payment_id      SERIAL PRIMARY KEY,
    order_id        INT           NOT NULL UNIQUE REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    amount          DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_date    DATE          NOT NULL DEFAULT CURRENT_DATE,
    payment_method  VARCHAR(40)   NOT NULL,
    payment_status  VARCHAR(30)   NOT NULL DEFAULT 'Pending',
    transaction_id  VARCHAR(100)  UNIQUE
);

-- 11. Customer Reviews
CREATE TABLE IF NOT EXISTS customer_review (
    review_id    SERIAL PRIMARY KEY,
    product_id   INT          NOT NULL REFERENCES product(product_id) ON UPDATE CASCADE ON DELETE CASCADE,
    customer_id  INT          NOT NULL REFERENCES customer(customer_id) ON UPDATE CASCADE ON DELETE CASCADE,
    rating       INT          NOT NULL CHECK (rating >= 1 AND rating <= 5),
    review_title VARCHAR(150),
    review_text  TEXT,
    review_date  DATE         NOT NULL DEFAULT CURRENT_DATE
);

-- 12. Admin Users
CREATE TABLE IF NOT EXISTS admin_user (
    admin_id      SERIAL PRIMARY KEY,
    username      VARCHAR(80) UNIQUE NOT NULL,
    email         VARCHAR(120),
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(50) DEFAULT 'SuperAdmin',
    created_at    DATE DEFAULT CURRENT_DATE,
    last_login    TIMESTAMP
);

-- 13. Admin Activity Logs
CREATE TABLE IF NOT EXISTS admin_activity_log (
    log_id     SERIAL PRIMARY KEY,
    admin_id   INT,
    action     VARCHAR(100) NOT NULL,
    details    TEXT,
    ip_address VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 14. Website Settings
CREATE TABLE IF NOT EXISTS website_settings (
    setting_key   VARCHAR(100) PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 15. Shipping Rates
CREATE TABLE IF NOT EXISTS shipping_rate (
    rate_id                 SERIAL PRIMARY KEY,
    state_name              VARCHAR(100) UNIQUE NOT NULL,
    shipping_charge         DECIMAL(10,2) NOT NULL DEFAULT 999.00,
    cod_charge              DECIMAL(10,2) NOT NULL DEFAULT 99.00,
    is_enabled              INT NOT NULL DEFAULT 1,
    free_shipping_threshold DECIMAL(10,2) NOT NULL DEFAULT 15000.00
);

-- 16. Business Expenses
CREATE TABLE IF NOT EXISTS business_expense (
    expense_id   SERIAL PRIMARY KEY,
    title        VARCHAR(150) NOT NULL,
    category     VARCHAR(80) NOT NULL,
    amount       DECIMAL(10,2) NOT NULL,
    expense_date DATE NOT NULL,
    description  TEXT,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 17. Website Policies
CREATE TABLE IF NOT EXISTS website_policy (
    policy_id    SERIAL PRIMARY KEY,
    policy_key   VARCHAR(100) UNIQUE NOT NULL,
    title        VARCHAR(255) NOT NULL,
    content_html TEXT NOT NULL,
    is_published INT NOT NULL DEFAULT 1,
    updated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 18. Persistent Media Storage (Fallback for serverless file uploads)
CREATE TABLE IF NOT EXISTS media_storage (
    media_id       SERIAL PRIMARY KEY,
    filename       VARCHAR(255) UNIQUE NOT NULL,
    folder         VARCHAR(80) NOT NULL DEFAULT 'products',
    media_type     VARCHAR(30) NOT NULL DEFAULT 'image',
    content_base64 TEXT NOT NULL,
    mime_type      VARCHAR(100) NOT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- -------------------------------------------------------------
-- VIEWS
-- -------------------------------------------------------------

CREATE OR REPLACE VIEW vw_product_catalog AS
SELECT
    pr.product_id,
    pr.product_name,
    pr.description,
    pr.price,
    pr.original_price,
    pr.stock_quantity,
    pr.unit,
    pr.image_url,
    pr.secondary_image_url,
    pr.rating,
    pr.review_count,
    pr.material,
    pr.color,
    pr.dimensions,
    pr.is_featured,
    pr.is_bestseller,
    pr.is_new,
    pr.category_id,
    cat.category_name,
    cat.image_url AS category_image
FROM product pr
JOIN category cat ON cat.category_id = pr.category_id;

CREATE OR REPLACE VIEW vw_order_summary AS
SELECT
    o.order_id,
    o.order_date,
    o.required_date,
    o.order_status,
    o.total_amount,
    c.customer_id,
    c.name AS customer_name,
    c.email AS customer_email,
    c.phone AS customer_phone,
    c.address AS customer_address,
    c.city AS customer_city,
    c.state AS customer_state,
    c.pincode AS customer_pincode,
    e.employee_id,
    e.name AS managed_by,
    p.payment_id,
    p.payment_status,
    p.payment_method,
    p.transaction_id,
    p.payment_date
FROM orders o
JOIN customer c  ON c.customer_id = o.customer_id
JOIN employee e  ON e.employee_id = o.employee_id
LEFT JOIN payment p ON p.order_id = o.order_id;
