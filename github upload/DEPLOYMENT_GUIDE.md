# Complete Vercel & GitHub Production Deployment Guide

This guide walks you through deploying **FurniCraft** to production on **Vercel** with a free, persistent **PostgreSQL cloud database** and persistent **cloud media storage**.

---

## 📋 Required External Services Overview

| Service | Purpose | Free Tier Available? | Setup Time |
| :--- | :--- | :--- | :--- |
| **GitHub** | Code repository & automatic Vercel CI/CD | ✅ Free | 2 minutes |
| **Vercel** | Serverless Python Flask hosting & global CDN | ✅ Free | 3 minutes |
| **Neon / Supabase** | Managed PostgreSQL database for production data | ✅ Free (0.5GB–1GB) | 3 minutes |
| **Cloudinary** (Recommended) | Persistent product image & banner storage | ✅ Free (25GB/month) | 3 minutes |
| **Razorpay** (Optional) | Credit/Debit Card, NetBanking & UPI gateway | ✅ Test Mode Free | Optional |

---

## Step 1: Create a GitHub Repository

1. Open [github.com](https://github.com) and log into your account.
2. Click the **+** icon in the top-right corner and select **New repository**.
3. Repository settings:
   - **Repository name**: `furnicraft-store` (or your preferred name)
   - **Visibility**: Set to **Private** (recommended for commercial stores) or **Public**.
   - Do **NOT** check "Initialize this repository with a README" (the folder already contains one).
4. Click **Create repository**.

---

## Step 2: Push the Production Folder to GitHub

Open terminal / command prompt in the `Furniture-Store-Production` folder:

```bash
cd "Furniture-Store-Production"

# Initialize Git
git init

# Add all files
git add .

# Create initial production commit
git commit -m "FurniCraft production ready build for Vercel"

# Rename branch to main
git branch -M main

# Link your GitHub repository (replace with your actual GitHub URL)
git remote add origin https://github.com/YOUR_USERNAME/furnicraft-store.git

# Push code to GitHub
git push -u origin main
```

---

## Step 3: Provision a Free PostgreSQL Database

Vercel's serverless functions require a cloud-hosted database because serverless local disk storage is ephemeral.

### Option A: Neon.tech (Recommended - Easiest & Fastest)
1. Go to [neon.tech](https://neon.tech) and sign up with GitHub.
2. Click **Create Project**, name it `furnicraft-db`, and select your nearest region (e.g., `Asia Pacific (Singapore)` or `Asia Pacific (Mumbai)`).
3. Under **Dashboard**, copy your **Connection string**. It will look like:
   ```
   postgresql://neondb_owner:npg_abcdef123456@ep-cool-wood-1234.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

### Option B: Supabase
1. Go to [supabase.com](https://supabase.com) and create a project.
2. Under **Project Settings -> Database -> Connection String**, copy the `URI` string.

---

## Step 4: Migrate Existing Data to PostgreSQL

Run the migration script to transfer all 17 existing tables, product images, categories, orders, shipping rates, and admin credentials into your new cloud database:

```bash
# In the Furniture-Store-Production directory:
python scripts/migrate_database.py --url "YOUR_POSTGRESQL_CONNECTION_STRING"
```

The script will automatically:
1. Create all 17 tables, foreign key constraints, and views (`vw_product_catalog`, `vw_order_summary`).
2. Transfer all 30 products, 8 categories, 36 state delivery rates, website settings, and admin logins.
3. Reset all primary key auto-increment sequences.
4. Verify record counts between SQLite and PostgreSQL.

---

## Step 5: Configure Persistent Cloud Image Storage (Cloudinary)

On serverless platforms like Vercel, files uploaded via the Admin Panel cannot be stored on the local container.

1. Sign up for free at [cloudinary.com](https://cloudinary.com).
2. From your Cloudinary Dashboard, copy the **API Environment Variable**:
   ```
   CLOUDINARY_URL=cloudinary://123456789012345:abcdefghijklmnopqrstuvw@your-cloud-name
   ```
*(Note: If you do not configure Cloudinary immediately, the application includes an automatic database storage fallback so the admin panel never crashes.)*

---

## Step 6: Deploy to Vercel

1. Go to [vercel.com](https://vercel.com) and log in with your GitHub account.
2. Click **Add New...** -> **Project**.
3. Find your `furnicraft-store` repository and click **Import**.
4. Configure the Project Settings:
   - **Framework Preset**: Select **Other**.
   - **Root Directory**: `./` (leave default).
   - **Build and Output Settings**: Leave defaults (Vercel uses `vercel.json` automatically).
5. Expand the **Environment Variables** section and add the following keys:

| Key | Example Value | Description |
| :--- | :--- | :--- |
| `SECRET_KEY` | `f8a92b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f` | Flask session cookie encryption key |
| `DATABASE_URL` | `postgresql://user:pass@ep-xyz.neon.tech/neondb?sslmode=require` | Your PostgreSQL connection string |
| `FLASK_ENV` | `production` | Production environment flag |
| `SESSION_COOKIE_SECURE` | `true` | Enforces HTTPS-only cookies |
| `CLOUDINARY_URL` | `cloudinary://12345:abcde@your-cloud` | Cloud media storage (optional but recommended) |
| `RAZORPAY_KEY_ID` | `rzp_live_...` | Optional online payment key |
| `RAZORPAY_KEY_SECRET` | `...` | Optional online payment secret |

6. Click **Deploy**.

Vercel will install dependencies from `requirements.txt`, compile `api/index.py`, and launch your production application within 1–2 minutes!

---

## Step 7: Verify the Live Deployment

Once the build completes:
1. Open your live Vercel URL (e.g. `https://furnicraft-store.vercel.app/`).
2. Check the diagnostic endpoint:
   `https://furnicraft-store.vercel.app/api/health`
   It should return:
   ```json
   {
     "status": "online",
     "database": {
       "status": "healthy",
       "engine": "PostgreSQL",
       "connected": true
     }
   }
   ```
3. Test Storefront: Browse products, add to cart, proceed to checkout.
4. Test Admin Panel: Navigate to `/admin/login`, log in with your credentials, update settings, and test orders.

---

## Step 8: Connect a Custom Domain (Optional)

1. In the Vercel Dashboard, go to your project -> **Settings** -> **Domains**.
2. Enter your custom domain (e.g. `furnicraft.in` or `www.furnicraft.in`).
3. Follow the DNS instructions to add the required `CNAME` or `A` records in your domain registrar (GoDaddy, Namecheap, Cloudflare, etc.).
4. Vercel automatically issues and renews free SSL certificates.

---

## Troubleshooting Common Deployment Errors

### 1. `500 Internal Server Error` on initial load
- Check the Vercel Runtime Logs: Project -> **Deployments** -> Click latest -> **Functions** tab.
- Most common cause: `DATABASE_URL` is missing or contains special characters in the password that need URL encoding. Ensure your connection string includes `?sslmode=require`.

### 2. Admin Panel says "Unauthorized" immediately after login
- Make sure `SECRET_KEY` is defined in Vercel Environment Variables.
- If testing on HTTP without a custom domain SSL, temporarily set `SESSION_COOKIE_SECURE=false`.

### 3. Uploaded product images disappear after a few minutes
- This occurs if media is saved locally without Cloudinary or S3. Ensure `CLOUDINARY_URL` is set in Vercel Environment Variables so images persist permanently on CDN.
