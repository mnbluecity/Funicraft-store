# Production Security Checklist & Hardening Standards

This document verifies the security configurations and hardening standards implemented in **FurniCraft** for production deployment.

---

## 🔒 Security Audit Matrix

| Security Domain | Standard Implemented | Status |
| :--- | :--- | :--- |
| **Authentication** | Password hashing with PBKDF2 SHA-256 via `werkzeug.security` | ✅ Enforced |
| **Admin Protection** | IP-based rate limiting (15 failed attempts / 5 mins) & session verification | ✅ Enforced |
| **SQL Injection** | 100% parameterized queries (`?` in SQLite, `%s` in PostgreSQL). Zero raw string concatenation | ✅ Enforced |
| **Session Security** | `HttpOnly=True`, `SameSite=Lax`, `Secure=True` (HTTPS-only cookies) | ✅ Enforced |
| **File Upload Safety** | MIME type verification, extension whitelist (`.png`, `.jpg`, `.jpeg`, `.webp`, `.mp4`), `secure_filename()` sanitization, 5MB image / 50MB video size caps | ✅ Enforced |
| **Payment Verification**| Server-side Razorpay HMAC-SHA256 signature calculation & webhook authentication | ✅ Enforced |
| **Pricing Integrity** | Subtotals and delivery charges are calculated strictly on the backend from database prices; client-provided subtotals are never trusted | ✅ Enforced |
| **Cross-Site Scripting**| Content sanitization in frontend rendering; JSON serialization for public configurations | ✅ Enforced |
| **Secrets Management** | Production credentials loaded strictly through environment variables. Zero hardcoded secrets | ✅ Enforced |
| **Audit Logging** | All administrative state changes (product edits, status updates, settings updates) recorded in `admin_activity_log` with IP address and timestamp | ✅ Enforced |

---

## 🛡️ Pre-Launch Production Recommendations

1. **Rotate Admin Password**:
   - Log into `/admin/` with initial credentials and navigate to **Admin Security** (`#view-account`).
   - Change your password to a strong 12+ character phrase containing letters, numbers, and symbols.
2. **Set a Strong `SECRET_KEY`**:
   - In your Vercel Project Settings, set `SECRET_KEY` to a random 64-character hexadecimal string:
     ```bash
     python -c "import secrets; print(secrets.token_hex(32))"
     ```
3. **Keep Database Credentials Private**:
   - Never commit `.env` or paste your `DATABASE_URL` in public issues or chatrooms.
   - Use read/write users with restricted privileges if deploying to an enterprise VPC.
4. **HTTPS Enforcement**:
   - Vercel automatically enforces HTTPS across all domains and redirects HTTP traffic to HTTPS.
