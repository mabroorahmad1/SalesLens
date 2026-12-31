<div align="center">

<img src="./assets/hero-banner.svg" alt="SalesLens — Track Sales. Monitor Budget. Grow Smarter." width="100%" />

<br />

[![Python](https://img.shields.io/badge/Python-3.11%2B-1a7b54?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-0f3d2b?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19-1a7b54?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-0f3d2b?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Motor%20%7C%20PyMongo-1a7b54?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Tests](https://img.shields.io/badge/pytest-41%20passed-10b981?style=flat-square&logo=pytest&logoColor=white)](#testing--verification)

<br />

<img src="./assets/animated-typing.svg" alt="Multi-tenant sales analytics, async CSV ingestion, and real-time reporting" width="820" />

</div>

<p align="center">
  <a href="#overview">Overview</a> •
  <a href="#key-features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#api-endpoints">API</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#testing--verification">Testing</a>
</p>

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Overview

**SalesLens** is a full-stack, multi-tenant sales reporting and data ingestion platform built with **FastAPI**, **MongoDB**, and **React 19 + TypeScript**. Organizations can securely register workspaces, invite role-scoped team members, upload large CSV order datasets for background processing, audit row-level validation errors, and explore real-time KPIs, revenue trends, and exportable reports.

> All visual assets in this README (hero banner, animated typing headline, section separators, and footer wave) are **100% self-contained SVGs** stored locally in [`assets/`](./assets/) with zero external runtime dependencies.

<div align="center">
  <img src="./frontend/public/dashboard-preview.png" alt="SalesLens Dashboard Preview" width="92%" />
</div>

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Key Features

| Capability | Description |
| :--- | :--- |
| **Multi-Tenant Org Isolation** | Strict `org_id` scoping enforced across orders, imports, reports, pipelines, and user management. |
| **Auth & Role-Based Access** | Argon2id password hashing, HttpOnly `SameSite=Strict` JWT sessions with auto-refresh, and owner/member RBAC rules. |
| **Resilient CSV Ingestion** | Streaming uploads (up to 200 MB), supervised background worker with leases & heartbeats, chunked processing, deduplication, and job retries. |
| **Row-Level Error Auditing** | Strict CSV contract validation (header/BOM, delimiter, schema, discount rules) with filterable error inspection and CSV download. |
| **Analytics & Reporting** | KPIs, sales trends (`day` / `week` / `month`), top products, top customers, regional/channel/status breakdowns, and CSV exports. |
| **Hardened Security Layer** | Sliding-window rate limiting, security headers middleware, NoSQL/SQL/XSS injection checks, and ObjectId validation via MongoDB `$jsonSchema`. |
| **Precision Money Handling** | Monetary values stored and computed in integer minor units to eliminate floating-point drift. |
| **Modern Responsive UI** | Built with React 19, Vite, Tailwind CSS v4, Lucide icons, Sonner toasts, skeleton loaders, keyboard shortcuts (`Ctrl/Cmd+B`), and reduced-motion support. |

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Architecture

```text
SalesLens/
├── assets/                   # Self-contained animated SVG assets for README
│   ├── hero-banner.svg
│   ├── animated-typing.svg
│   ├── section-divider.svg
│   └── footer-wave.svg
├── backend/                  # FastAPI + MongoDB API & ingestion worker
│   ├── app/
│   │   ├── core/             # Config, DB client, JWT/Argon2, rate limit, security middleware
│   │   ├── features/         # Vertical slices: auth, users, imports, orders, reports
│   │   ├── shared/           # Errors, file storage, ObjectId helpers, money, pagination, soft delete
│   │   ├── main.py           # FastAPI app, lifespan worker supervision, SPA static serving
│   │   └── worker_main.py    # Standalone worker entrypoint
│   ├── scripts/              # create_admin.py & ensure_indexes.py ($jsonSchema + indexes)
│   └── tests/                # Pytest test suite (41 tests)
├── frontend/                 # React 19 + TypeScript + Vite SPA
│   ├── public/               # Icons, logos, dashboard preview image
│   └── src/
│       ├── features/         # auth, dashboard, orders, reports, imports, users
│       ├── shared/           # layout, API client, router, UI primitives
│       └── styles/           # Design tokens (tokens.css)
├── .env.example              # Environment configuration template (no secrets)
├── render.yaml               # Render deployment blueprint
└── render-build.sh           # Full-stack Render build script
```

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Tech Stack

- **Backend**: Python 3.11+, FastAPI, Uvicorn, Pydantic v2 & `pydantic-settings`, Motor / PyMongo, PyJWT, Argon2 (`argon2-cffi`), AIOFiles
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Sonner, `class-variance-authority`, `clsx`, `tailwind-merge`
- **Database**: MongoDB (with `$jsonSchema` validators, BSON `ObjectId` references, and automated index provisioning)
- **Tooling & Testing**: Pytest, `pytest-asyncio`, HTTPX, Oxlint
- **Deployment**: Render Blueprint (`render.yaml`) serving both the FastAPI API and built React SPA from one service

<img src="./assets/section-divider.svg" alt="" width="100%" />

## API Endpoints

Interactive OpenAPI docs are available at `/docs` and `/redoc` when the backend is running.

| Domain | Endpoints |
| :--- | :--- |
| **System** | `GET /health` · `GET /ready` |
| **Auth** | `POST /api/v1/auth/login` · `POST /api/v1/auth/register-organization` · `POST /api/v1/auth/logout` · `POST /api/v1/auth/refresh` · `GET /api/v1/auth/me` |
| **Users** | `GET /api/v1/users` · `POST /api/v1/users` · `PATCH /api/v1/users/{user_id}` · `DELETE /api/v1/users/{user_id}` |
| **Imports** | `POST /api/v1/imports` · `POST /api/v1/imports/upload` · `GET /api/v1/imports` · `GET /api/v1/imports/{job_id}` · `GET /api/v1/imports/{job_id}/errors` · `GET /api/v1/imports/{job_id}/errors.csv` · `POST /api/v1/imports/{job_id}/retry` |
| **Orders** | `GET /api/v1/orders` · `GET /api/v1/orders/{order_id}` · `GET /api/v1/orders/export.csv` |
| **Reports** | `GET /api/v1/reports/kpis` · `GET /api/v1/reports/trend` · `GET /api/v1/reports/products` · `GET /api/v1/reports/customers` · `GET /api/v1/reports/regions` · `GET /api/v1/reports/channels` · `GET /api/v1/reports/status` · `GET /api/v1/reports/export.csv` |

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Quick Start

### 1. Environment Setup

Copy `.env.example` to `backend/.env` and fill in your local values (all `.env` files are git-ignored):

```bash
cp .env.example backend/.env
```

Key required variables:

| Variable | Description |
| :--- | :--- |
| `MONGO_URI` | MongoDB connection URI (replica set recommended for transactions) |
| `MONGO_DB` | Database name (default: `sales_lens`) |
| `JWT_SECRET` | Random 32+ character secret key for signing session tokens |
| `CORS_ORIGINS` | Comma-separated allowed origins (default: `http://localhost:5173,http://localhost:3000`) |

### 2. Backend

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt

# Optional: initialize indexes & bootstrap an owner account
python backend/scripts/ensure_indexes.py
python backend/scripts/create_admin.py

# Start the API server (with supervised background import worker)
uvicorn app.main:app --app-dir backend --reload --port 8000
```

### 3. Frontend

```bash
cd frontend
npm ci
npm run dev
```

For a production build served directly by FastAPI:

```bash
cd frontend && npm run build
```

<img src="./assets/section-divider.svg" alt="" width="100%" />

## Testing & Verification

| Check | Command | Latest Result |
| :--- | :--- | :--- |
| **Backend Tests** | `pytest -v` (in `backend/`) | **41 passed**, 0 failed |
| **Frontend Lint** | `npm run lint` (`oxlint` in `frontend/`) | **0 errors**, 9 warnings |
| **Frontend Build** | `npm run build` (`tsc -b && vite build`) | **Passed** |

Run the backend suite without a live database file using temporary env vars:

```powershell
# PowerShell
$env:MONGO_URI="mongodb://localhost:27017/saleslens_test"
$env:JWT_SECRET="test-only-jwt-secret-value-at-least-32-chars"
$env:APP_ENV="test"
cd backend; ..\.venv\Scripts\python.exe -m pytest -v
```

<img src="./assets/section-divider.svg" alt="" width="100%" />

<div align="center">
  <img src="./assets/footer-wave.svg" alt="SalesLens Footer" width="100%" />
</div>
