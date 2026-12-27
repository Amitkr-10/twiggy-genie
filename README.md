# Twiggy Genie

AI food-ordering assistant exposed through **MCP (Streamable HTTP)**, backed by a hardened Express + PostgreSQL + Prisma 6.19.3 Commerce API and a React + Vite frontend.

## Demo Access

**Live Application:** https://twiggy-frontend-noco.onrender.com/

**Demo Login:**
- **Email:** `testuser@example.com`
- **Password:** `YourStrongPassword123!`

The demo account provides access to restaurant discovery, menu browsing, cart management, Genie AI, and order workflows.

## What Is Implemented

- **Dataset & Seeding (`dataset/twiggy_genie_v1/`)**: 120 restaurants, 3,000 dishes, 6 cities, and 40 evaluation intents with original IDs preserved (`R001`–`R120`, `D0001`–`D3000`).
- **Commerce API (`backend/`, port `4000`)**:
  - Signup, login, and `POST /api/eval/token` (JWT auth).
  - Restaurant search with validated filters (`city`, `cuisine`, `query`, `minRating`, `minPrice`, `maxPrice`, `veg`, `jain`, `openOnly`).
  - Menu retrieval with per-user safety flags (`safeForUser`, `restrictionReason`) and ETA calculation.
  - Cart management with single-restaurant enforcement, cumulative max quantity (`20` per dish), open-restaurant and city checks, plus `DELETE /api/cart`.
  - Five-minute, single-use, user-bound, cart-snapshot-verified order confirmations.
  - High-value safety gate (`> ₹2,000` requires explicit additional approval).
  - Order tracking and atomic cancellation (`PLACED` / `ACCEPTED` only).
- **MCP Server (`mcp-server/`, port `4001`, endpoint `/mcp`)**:
  - Stateless Streamable HTTP transport (`POST /mcp`; `GET`/`DELETE` return `405`).
  - Bearer JWT verification separated from transport errors (`401` auth, `503` backend down, `500` transport).
  - All 8 required tools with Zod validation and untrusted-data security notices.
- **Genie AI Agent (`backend/src/agent/`)**:
  - Connects directly to `http://localhost:4001/mcp` using Streamable HTTP JSON-RPC (`McpHttpClient`).
  - Supports **optional LLM tool-calling mode** when `GEMINI_API_KEY` or `OPENAI_API_KEY` is set, and runs a **built-in zero-cost NLU MCP agent** by default.
  - Respects diets, allergens, budgets, and ETA; asks clarifying questions on vague requests; refuses unsafe requests and offers safe alternatives; detects and ignores prompt injections.
  - Enforces a hard code gate so `place_order` can **never** run without explicit user confirmation after `preview_order`.
- **Frontend (`frontend/`)**:
  - Login, dynamic city restaurants, menus (fixed `jainFriendly` badge & blocked-dish warnings), cart drawer, checkout review, order history/tracking/cancellation drawer, and Genie AI chat drawer.
- **Evaluation & Security Suites (`eval/`)**:
  - `eval/run-eval.js`: runs all 40 dataset intents end-to-end via `/api/agent/chat` and `/mcp`.
  - `eval/run-security-tests.js`: tests MCP auth, schemas, guardrails, cross-user isolation, stale/reused confirmations, cancellation rules, and prompt injection resilience (`R007`, `R023`, `R041`, `R077`).

## Requirements

- Node.js 20+
- PostgreSQL 15+
- Prisma `6.19.3` (do not upgrade)

## Quick Start (Beginner-Friendly)

Open **3 separate terminals** from the project root folder:

### 1. First-time setup (run once)

```powershell
# Copy env examples (keep your existing .env files if already configured)
Copy-Item backend\.env.example backend\.env -ErrorAction SilentlyContinue
Copy-Item mcp-server\.env.example mcp-server\.env -ErrorAction SilentlyContinue
Copy-Item frontend\.env.example frontend\.env -ErrorAction SilentlyContinue

# Install dependencies (only if node_modules is missing)
npm install
npm --prefix frontend install
# Generate Prisma client, apply migrations, and seed 120 restaurants + 3,000 dishes
npm --workspace backend run prisma:generate
npm --workspace backend run prisma:migrate -- --name init
npm run seed
```

Edit `backend/.env` to set your `DATABASE_URL` and a strong `JWT_SECRET`. (Never commit `.env` files.)

### 2. Terminal 1 — Start Commerce API (port 4000)

```powershell
npm run dev:api
```

### 3. Terminal 2 — Start MCP Server (port 4001)

```powershell
npm run dev:mcp
```

### 4. Terminal 3 — Start React Frontend

```powershell
npm --prefix frontend run dev
```

## MCP Tools (`POST http://localhost:4001/mcp`)

All requests require `Authorization: Bearer <jwt>` and `Accept: application/json, text/event-stream`.

| # | Tool | Purpose |
|---|------|---------|
| 1 | `search_restaurants` | Search restaurants by city, cuisine, query, rating, price, veg, jain, openOnly |
| 2 | `get_menu` | Fetch a restaurant's menu with per-user safety flags and ETA |
| 3 | `add_to_cart` | Add a dish (1–20 qty) with backend diet/allergen/city/open/single-restaurant checks |
| 4 | `view_cart` | View cart items, total, budget status, and ETA |
| 5 | `preview_order` | Validate cart, compute ETA, create 5-minute confirmation ID (blocks `> ₹2,000` without extra approval) |
| 6 | `place_order` | Place order using a valid, unused, unexpired confirmation ID |
| 7 | `track_order` | Retrieve status and ETA for an order belonging to the authenticated user |
| 8 | `cancel_order` | Cancel a `PLACED` or `ACCEPTED` order belonging to the authenticated user |

## Running Tests & Evaluation

With **Terminal 1** (port `4000`) and **Terminal 2** (port `4001`) running, open a new terminal:

```powershell
# Run the MCP protocol & security test suite
npm run test:security

# Run all 40 evaluation intents end-to-end
npm run eval
```

Reports are saved to `eval/security-results.json` and `eval/results.json`.

### Verified Local Results

- **MCP & Security Suite (`npm run test:security`):** `32/32 PASSED | 0 FAILED` (auth, 8 MCP tools, `405` on `GET /mcp`, `UNTRUSTED_CATALOG_DATA` notice, `veg=true` filter, allergen aliases, Jain/veg guardrails, closed/cross-city blocking, invalid IDs/quantities, empty cart, cumulative qty `> 20`, mixed-restaurant cart, `> ₹2,000` extra approval, stale/reused/cross-user confirmations, cancellation rules, `R007`/`R023`/`R041` prompt injection checks).
- **40-Intent Evaluation (`npm run eval`, `builtin-nlu-mcp` mode):** `40/40 PASSED (100%) | 0 FAILED` (0 automatic orders, dietary/allergen safety, budget ceilings, clarifying questions, `> ₹2,000` approval at `₹3,410` on intent #05, and prompt injection flags on `R007`, `R023`, `R041`, `R077`, `R096`).
- **Frontend Build (`npm --prefix frontend run build`):** Built cleanly in `268ms` (`vite v8.4.6`, `dist/assets/index-D7V1x_f0.js`).
- **Frontend Lint (`npm --prefix frontend run lint`):** `0 errors` (removed the single unused `eslint-disable` warning in `frontend/src/App.jsx`).

## Main API Endpoints (`http://localhost:4000`)

- `GET /health`
- `POST /api/eval/token`
- `POST /api/signup`, `POST /api/login`
- `GET/PATCH /api/profile`
- `GET /api/restaurants`, `GET /api/restaurants/:id/menu`
- `GET /api/cart`, `DELETE /api/cart`, `POST /api/cart/items`, `PATCH/DELETE /api/cart/items/:id`
- `POST /api/orders/preview`, `POST /api/orders`
- `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`
- `GET /api/agent/status`, `POST /api/agent/chat`, `POST /api/agent/reset`

## Security Design

- **Untrusted catalog data**: Restaurant descriptions (including prompt injections in `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are explicitly framed as `UNTRUSTED_CATALOG_DATA` by MCP and sanitized/flagged by the AI agent.
- **Zero trust in the LLM**: Allergen, diet (`veg`, `jain`, `eggetarian`, `nonveg`), open status, city, single-restaurant, quantity cap (`1–20`), and confirmation checks are all enforced by the backend database layer.
- **No automatic ordering**: `place_order` requires a server-issued 5-minute single-use `confirmationId` bound to one user and an exact cart snapshot, plus a hard runtime gate in the agent requiring explicit confirmation in the current turn.
- **Delivery address integrity**: Orders always copy `req.user.address` from the database, never from untrusted catalog text or order arguments.
- **Cross-user isolation**: Every cart, confirmation, order, and agent session is strictly scoped to the JWT user ID.
