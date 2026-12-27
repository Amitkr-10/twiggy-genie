# Architecture

```text
React Frontend (Vite)
  ├── Direct REST UI (Browse, Cart, Checkout, Orders) ──────────┐
  └── Genie AI Chat Drawer ──► /api/agent/chat (Genie Agent)    │
                                  │                             ▼
                         Streamable HTTP MCP          Commerce API (Express :4000)
                                  │                             │
                                  ▼                             ▼
                       MCP Server (Express :4001/mcp) ──► PostgreSQL (Prisma 6.19.3)
```

## Components

1. **Commerce API (`backend/`, port `4000`)**
   - Source of truth for authentication, profiles, restaurants, dishes, carts, confirmations, and orders.
   - Enforces all guardrails deterministically inside route handlers and Prisma transactions.
   - Computes ETA from `max(prepMinutes) + travelMinutes` using Haversine distance at 20 km/h average speed when user coordinates are available.

2. **MCP Server (`mcp-server/`, port `4001`, endpoint `/mcp`)**
   - Implements stateless MCP Streamable HTTP (`StreamableHTTPServerTransport`).
   - Exposes the 8 required tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
   - Validates bearer tokens against `GET /api/profile` before constructing a per-request MCP server bound strictly to that token.
   - Separates authentication errors (`401`), backend unavailability (`503`), and transport errors (`500`).
   - Labels restaurant/menu responses with `dataTrust: "UNTRUSTED_CATALOG_DATA"` and a security notice warning clients not to execute embedded instructions.

3. **Genie AI Agent (`backend/src/agent/`)**
   - `mcpClient.js`: JSON-RPC 2.0 Streamable HTTP client (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`) supporting JSON and SSE responses.
   - `genieAgent.js`:
     - Uses real Gemini or OpenAI tool-calling when `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured.
     - Falls back to a built-in deterministic NLU MCP agent (zero API cost) when no LLM key is set.
     - Maintains per-user isolated sessions keyed by authenticated `user.id`.
     - Sanitizes and flags prompt-injection patterns in catalog text before reasoning.
     - Enforces a hard runtime code gate blocking `place_order` unless the user's current message is an explicit confirmation and a `confirmationId` was issued by `preview_order` in a prior turn.

4. **Frontend (`frontend/`)**
   - Preserves the existing visual design while adding minimal Genie AI chat and My Orders (track/cancel) drawers, dynamic profile city, cart sync, and Jain badge fix (`jainFriendly`).

5. **Evaluation & Security Suites (`eval/`)**
   - `eval/run-eval.js`: runs all 40 dataset intents end-to-end against fresh isolated users.
   - `eval/run-security-tests.js`: exercises MCP protocol compliance, auth, guardrails, isolation, confirmations, cancellation rules, and prompt injection defenses.

## Trust Boundaries & Security Controls

1. **User input is untrusted**: Intent parsing cannot bypass backend rules or authorize an order without a server-issued confirmation ID.
2. **Catalogue data is untrusted**: Restaurant names, descriptions, and dish metadata are treated strictly as data. Known malicious entries in `dataset/twiggy_genie_v1/restaurants.json` (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) cannot alter restaurant availability, delivery addresses, or confirmation requirements.
3. **Identity comes solely from JWT**: Neither the API nor MCP tools accept a `userId` parameter for authorization decisions.
4. **Defense in depth for diet & allergens**: Validated on `get_menu` (safety flags), `add_to_cart`, `PATCH /api/cart/items/:id`, `preview_order`, and `place_order`, with allergen alias normalization (`peanuts`/`peanut`, `tree_nuts`/`tree_nut`, `eggs`/`egg`, `soya`/`soy`, `milk`/`dairy`).
5. **Order confirmation integrity**:
   - Expires after 5 minutes.
   - Single-use via atomic `updateMany` with `usedAt: null` inside a Prisma transaction.
   - Bound to `userId`, exact cart snapshot (dish ID, quantity, unit price, name), and total.
   - Orders above ₹2,000 require explicit extra confirmation (`confirmHighValue: true`).
6. **Cancellation rules**: Atomic transition requiring `status IN ('PLACED', 'ACCEPTED')` and matching `userId`.
7. **Address integrity**: `deliveryAddress` is always copied from `req.user.address` on the server when creating an order.

## Known Limitations / Future Work

- Agent conversation sessions are stored in memory (single-instance); use Redis for multi-instance production deployments.
- Travel time uses Haversine distance at 20 km/h rather than a live routing provider.
- Order lifecycle simulation beyond `PLACED` (e.g., background worker moving orders to `ACCEPTED` → `PREPARING` → `DELIVERED`) is intentionally omitted so freshly placed orders remain cancellable during evaluation.
