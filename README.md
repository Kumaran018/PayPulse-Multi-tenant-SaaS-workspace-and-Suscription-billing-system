# PayPulse — Multi-Tenant B2B SaaS Workspace & Operations Platform

PayPulse is a production-ready multi-tenant B2B SaaS workspace platform built with **FastAPI**, **Supabase PostgreSQL (+ Supabase Storage)**, and **React + Vite**. It features strict tenant isolation, dedicated **Owner** and **Member** dashboards, direct NPCI UPI QR + Razorpay 3-step GST billing, persistent multi-format file transfers, role-gated private vaults, immutable audit logs, live messaging, and scoped workspace API keys.

---

## Architecture Overview

```mermaid
flowchart LR
    U["Browser Client<br/>(React 19 + Vite + Tailwind CSS)"] -->|HTTPS + JWT| API["FastAPI Backend<br/>(/api/* Routers + CORS)"]

    subgraph TenantGuard["Tenant & RBAC Layer"]
        API --> Auth["JWT Auth & Portal Separation<br/>(Owner Portal vs Member Portal)"]
        Auth --> OrgScope["Strict organizationId Scoping<br/>(Multi-Workspace Memberships)"]
    end

    subgraph CoreServices["Workspace Modules"]
        OrgScope --> Tasks["Tasks & Kanban / Analytics"]
        OrgScope --> Vault["Role-Gated Private Vault<br/>(ADMIN_ONLY / ALL_MEMBERS)"]
        OrgScope --> Transfers["Bidirectional Multi-File Transfers<br/>(Word, Excel, PPT, PDF, ZIP)"]
        OrgScope --> Billing["3-Step Checkout + 18% GST<br/>(Direct UPI QR & Razorpay)"]
        OrgScope --> Audit["Immutable Audit Log & Notifications"]
        OrgScope --> DevKeys["Scoped API Keys (pp_live_...)<br/>& Webhook Tester"]
    end

    CoreServices --> SupaDB[("Supabase PostgreSQL<br/>(asyncpg + JSONB Tables + BYTEA)")]
    Transfers -.->|Optional Bucket| SupaStore["Supabase Storage<br/>(transfers bucket)"]
    Billing -.->|NPCI Deep Link / HMAC| UPI["UPI Apps / Razorpay"]
```

---

## Key Capabilities

- **Multi-Tenant Organization Isolation & Switcher:** Users can belong to multiple company workspaces via `memberships` (`userId`, `organizationId`, `role`) and switch workspaces seamlessly with freshly scoped JWT tokens (`POST /api/workspaces/switch/{orgId}`).
- **Separate Owner & Member Portals & Dashboards:** Dedicated login/signup portals route Workspace Owners/Management to the full administrative console (`/dashboard`) and Workspace Members to a streamlined Member Dashboard (`/member-dashboard`) with **"Assigned Tasks by Owner"**, filtered Shared Vault access, Team Directory, and Messaging.
- **Persistent Supabase File Transfers (`/transfers`):** Bidirectional multi-file uploads supporting Word (`.doc`, `.docx`), Excel (`.xls`, `.xlsx`, `.csv`), PowerPoint (`.ppt`, `.pptx`), PDF, ZIP archives, and arbitrary media—persisted in Supabase PostgreSQL `transfer_files` (`BYTEA`) or optional **Supabase Storage** (`transfers` bucket) with per-recipient targeting, unread transfer badges, individual downloads with original MIME headers, and on-the-fly `.zip` bundle streaming.
- **3-Step Payment Gateway & 18% GST Invoices (`/billing`):**
  - Supports **FREE** (10 seats), **PRO** (`₹999/mo`, 30 seats), **BUSINESS** (`₹2,500/mo`, 60 seats), **ENTERPRISE** (`₹5,000/mo`, 120 seats), and **CORPORATE** (`₹12,000/mo`, unlimited seats).
  - Generates real scannable NPCI UPI QR codes (`qrcode.react`) with 12-digit UTR verification or optional **Razorpay** HMAC-SHA256 verification, idempotency key protection, subtotal + `18% GST` tax breakdown, and downloadable GST receipts.
  - Smart Downgrade Protection (`POST /api/billing/downgrade`) prevents plan downgrades when active seats or tasks exceed target tier limits.
- **Enterprise Governance & Developer Tools:**
  - **Immutable Audit Log (`/audit-logs`):** Captures workspace creation, task assignments, member invites, vault updates, API key changes, and billing events.
  - **Role-Gated Private Vault (`/vault`):** Enforces `ADMIN_ONLY` vs. `ALL_MEMBERS` access on the backend alongside plan-based note quotas.
  - **Developers & API (`/developers`):** Create masked workspace API keys (`pp_live_...`), revoke keys, and test signed webhook event payloads.
  - **One-Click Demo Seeder & Command Palette (`Ctrl+K`):** Instant enterprise seed data (`POST /api/workspace/seed-demo`) across Finance, Analyst, HR, Product, and Owner roles.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, `asyncpg` (PostgreSQL async pool), `httpx` (Supabase Storage), `python-jose` (JWT), `bcrypt` |
| **Frontend** | React 19, Vite, Tailwind CSS, Lucide Icons, `qrcode.react` |
| **Database & Storage** | Supabase PostgreSQL (14 auto-migrated JSONB tables + `transfer_files` + optional Supabase Storage bucket); local SQLite (`aiosqlite`) fallback when `DATABASE_URL` is blank |
| **Deployment** | Render (`render.yaml` + `backend/Procfile`), Vercel (`frontend/vercel.json`), Netlify (`frontend/public/_redirects`) |

---

## Local Development Setup

### Prerequisites
- **Node.js** 18+ and `npm`
- **Python** 3.11+
- A free **Supabase** PostgreSQL project (or leave `DATABASE_URL` blank for automatic local SQLite testing)

### 1. Configure Environment Variables

Copy the example environment templates and customize your secrets:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

In `backend/.env`:
- Set `DATABASE_URL` to your Supabase PostgreSQL Pooler URI (found under **Supabase → Connect → Transaction/Session Pooler**).
- *(Optional)* Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to offload uploaded files to Supabase Storage; if omitted, files are stored cleanly in Supabase PostgreSQL `transfer_files`.
- Set a strong random `JWT_SECRET`.
- Set `MERCHANT_UPI_ID` and `MERCHANT_NAME` for live UPI QR checkout (leave `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` blank for Direct UPI QR mode).

In `frontend/.env`:
- Leave `VITE_API_URL=` empty during local Vite development so `/api/*` requests proxy automatically to `http://127.0.0.1:8000`.

### 2. Install Dependencies

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ..

cd frontend
npm install
cd ..
```

### 3. Run Both Servers

From the repository root:

```bash
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API & Docs:** `http://127.0.0.1:8000/docs`
- **Health Check:** `http://127.0.0.1:8000/api/health`

---

## Cloud Deployment Guide (Supabase + Render + Vercel)

### 1. Database (Supabase — Free Tier)
1. Create a free project on [supabase.com](https://supabase.com).
2. Click **Connect** at the top of your Supabase dashboard → choose **Session Pooler** (port `5432`) or **Transaction Pooler** (port `6543`) for IPv4 compatibility with Render.
3. Copy the `postgresql://...` connection string (replacing `[YOUR-PASSWORD]` with your database password).

### 2. Backend (Render)
1. Push this repository to GitHub and connect it in **Render** as a Web Service with **Root Directory** = `backend` (or Blueprint via `render.yaml`).
2. Render runs `pip install -r requirements.txt` and starts `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
3. Configure environment variables (`DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `FRONTEND_URL`, `MERCHANT_UPI_ID`). Tables and indexes are created automatically on startup.
4. Verify deployment health at `https://<your-render-service>.onrender.com/api/health` (`"engine": "supabase-postgres"`).

### 3. Frontend (Vercel or Netlify)
1. Import the repository with **Root Directory** set to `frontend`.
2. Build command: `npm run build`, Output directory: `dist`.
3. Add environment variable `VITE_API_URL=https://<your-render-service>.onrender.com`.
4. Update `CORS_ORIGINS` and `FRONTEND_URL` on Render with your live `https://<your-app>.vercel.app` URL.
5. SPA rewrites are preconfigured in `frontend/vercel.json` (Vercel) and `frontend/public/_redirects` (Netlify), ensuring refreshes on `/dashboard`, `/member-dashboard`, `/transfers`, and `/billing` resolve cleanly.
