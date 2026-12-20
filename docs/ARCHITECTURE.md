# BlanketRun — Architecture, Data Model and API Contract

> Every blanket finds someone who needs it.

BlanketRun coordinates winter essentials between **donors**, **collection points**, **shelters**, **volunteers** and **admins**.
This document describes the planned system and the contracts that every phase must follow.

---

## 1. Project folder structure

```text
blanketrun/
├── README.md                     # setup, run, test and deploy guide
├── .gitignore
├── docs/
│   ├── ARCHITECTURE.md           # this file
│   └── PLAN.md                   # four-day implementation plan
├── frontend/                     # React + Vite + TypeScript + Tailwind CSS
│   ├── .env.example              # VITE_API_URL only (no secrets)
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts            # dev proxy /api -> local API
│   ├── public/favicon.svg
│   └── src/
│       ├── main.tsx
│       ├── App.tsx               # routes
│       ├── index.css             # Tailwind v4 theme tokens
│       ├── lib/                  # api client, labels, formatting, helpers
│       ├── components/
│       │   ├── ui/               # Button, Badge, Modal, Field, Toast, states
│       │   └── layout/           # Logo, SiteHeader, SiteFooter, AppShell
│       ├── features/
│       │   ├── landing/          # hero visual and landing blocks
│       │   └── donations/        # donor inventory: hook, form, cards
│       └── pages/                # Landing, AppHome, DonorInventory, ...
├── backend/                      # Node.js 20 Lambda code, plain ESM JavaScript
│   ├── .env.example              # TABLE_NAME, AWS_REGION, CORS_ORIGIN, ...
│   ├── package.json
│   ├── template.yaml             # AWS SAM: DynamoDB, Lambda, HTTP API, IAM
│   ├── vitest.config.mjs
│   ├── src/
│   │   ├── lambda.mjs            # Lambda factory: event -> router + DynamoStore (not used locally)
│   │   ├── handlers/             # one Lambda entry per route group: donations, requests, deliveries, dashboard
│   │   ├── app.mjs               # router + error handling, no AWS imports
│   │   ├── lib/                  # validation, errors, activity helpers
│   │   ├── domain/               # pure business rules (inventory, requests, deliveries)
│   │   ├── routes/               # donations, requests, deliveries, dashboard
│   │   ├── store/                # dynamoStore (AWS SDK v3), memoryStore (local/tests), keys
│   │   └── data/                 # sampleData.mjs + seedDonations.mjs, always flagged isSample: true
│   ├── local/server.mjs          # local HTTP server for development (MemoryStore, NOT deployed)
│   ├── scripts/
│   │   ├── seed.mjs              # writes demo data to DynamoDB
│   │   ├── bundle.mjs            # esbuild check of the four Lambda entries
│   │   └── smoke-test.ps1        # PowerShell smoke test for a live API (local or AWS)
│   └── test/                     # vitest: domain rules, API workflow, store commands
└── amplify.yml                   # AWS Amplify Hosting build spec
```

The frontend and backend are separate packages. They share only the HTTP contract below.

---

## 2. Architecture diagram

```mermaid
flowchart LR
    subgraph Browser["Web browser"]
        UI["React + Vite + Tailwind<br/>landing, donor inventory,<br/>shelter, volunteer, admin, impact"]
    end

    subgraph AWS["AWS account (one region)"]
        AMP["AWS Amplify Hosting<br/>static files, HTTPS, CDN"]
        APIGW["Amazon API Gateway<br/>HTTP API + CORS"]
        LAMBDA["AWS Lambda (Node.js 20)<br/>4 functions sharing a router"]
        DDB[("Amazon DynamoDB<br/>BlanketRun table + GSI1")]
        CW["Amazon CloudWatch Logs"]
        S3["Amazon S3 (P2 only)<br/>donation photos"]
        COG["Amazon Cognito (P2 only)<br/>sign-in"]
    end

    UI -- "HTTPS: loads the app" --> AMP
    UI -- "fetch JSON to VITE_API_URL" --> APIGW
    APIGW -- "invokes" --> LAMBDA
    LAMBDA -- "AWS SDK v3, IAM role" --> DDB
    LAMBDA -- "logs and errors" --> CW
    LAMBDA -. "presigned upload, P2" .-> S3
    UI -. "sign-in token, P2" .-> COG
    APIGW -. "JWT authorizer, P2" .-> COG
```

**Request path (production):** browser → Amplify (static app) → API Gateway HTTP API → Lambda → DynamoDB.
**Request path (local dev):** browser → Vite dev server with a proxy (`/api/*` → `http://127.0.0.1:8787/*`) → local API server that runs the same `app.mjs` router.

---

## 3. Important AWS decisions in plain language

### 3.1 Why AWS Lambda + API Gateway + DynamoDB

The hackathon requires a real serverless AWS backend. This stack is also a good fit:

- **No servers to manage.** AWS runs the code when a request arrives and bills per request.
- **Cheap at demo scale.** These services have generous always-free tiers.
- **Pay for what you use.** Nothing runs when nobody uses the app.

### 3.2 Amazon API Gateway (HTTP API) is the front door

API Gateway gives the browser one HTTPS address. It sends each request to the Lambda function.
It also answers the browser's CORS preflight check (the security check that blocks cross-site calls).
We use the **HTTP API** type, not the older REST API type, because it is cheaper and simpler.

### 3.3 Four Lambda functions that share one router

The code has a router (`src/app.mjs`), the same idea as an Express app. `createApp({ routes })` mounts only the route groups a function needs.
There is one small Lambda entry per domain in `src/handlers/`:

| Function | Route group | Endpoints |
| --- | --- | --- |
| `DonationsFunction` | `donations` | `/donations`, `/donations/{id}` |
| `RequestsFunction` | `requests` | `/requests`, `/requests/{id}` |
| `DeliveriesFunction` | `deliveries` | `/deliveries`, `/deliveries/{id}/claim`, `/deliveries/{id}/status` |
| `DashboardFunction` | `dashboard` | `/health`, `/dashboard/stats` |

Why separate functions? Each one gets its own IAM role with only the permissions it needs (the dashboard is read-only), and API Gateway sends each path to one function. They still share one router, one domain layer and one table, so there is little duplicated code.

`src/lambda.mjs` builds the handler: read the API Gateway event, call the app with `DynamoStore`, return the response. It is the **only** place that reads `TABLE_NAME` and `CORS_ORIGIN` and creates AWS SDK clients. `local/server.mjs` uses `createApp` with all route groups and `MemoryStore` instead; the Lambda handlers never import `MemoryStore`.

### 3.4 One DynamoDB table (`BlanketRun`) with one global secondary index

DynamoDB is a key-value store with fast lookups by key. It has no joins, so the design starts from the questions the app asks:

| Access pattern | How it is served |
| --- | --- |
| Get one donation / request / delivery | `GetItem` with `PK = <TYPE>#<id>`, `SK = META` |
| List all donations, newest first | `Query GSI1` where `GSI1PK = DONATION`, descending |
| List all requests, newest first | `Query GSI1` where `GSI1PK = REQUEST`, descending |
| List all deliveries, newest first | `Query GSI1` where `GSI1PK = DELIVERY`, descending |
| Recent activity feed | `Query PK = ACTIVITY`, descending, `Limit 20` |
| Claim a delivery safely | `UpdateItem` with a condition expression (see 3.5) |
| Approve a request / complete a delivery | `TransactWriteItems` (all items change, or none) |

Status and item-type filters are applied in code after the query. The demo dataset is small (tens to hundreds of items). Every list query follows `LastEvaluatedKey` pagination, so it stays correct when data grows.

Why one table instead of four? One table is cheaper to deploy, keeps the SAM template small, and every entity gets the same simple access pattern through `GSI1`.

### 3.5 Preventing two volunteers from claiming the same delivery

A normal "read then write" is unsafe. Two volunteers can read "available" at the same moment and both write their name.

DynamoDB fixes this with a **conditional write**. One request says:

```text
UPDATE delivery WHERE id = :id
SET status = "claimed", claimedBy = :volunteer
ONLY IF claimedBy does not exist AND status = "available"
```

DynamoDB checks the condition and writes in one atomic step. The first request wins.
Every other request gets `ConditionalCheckFailedException`, and the API returns **409 `DELIVERY_ALREADY_CLAIMED`**.

### 3.6 Transactions for multi-item changes

Approving a request must reserve stock on one or more donations **and** update the request.
Completing a delivery must update the delivery, the donations and the request.
If half of that fails, the inventory numbers become wrong. `TransactWriteItems` writes up to 100 items in one all-or-nothing step.

### 3.7 Why not Amplify Data, Supabase or Firebase

The brief requires API Gateway, Lambda and DynamoDB, and wants the logic in plain readable code. Amplify Hosting is used only to serve the frontend.
Supabase, Firebase or Convex are not used anywhere.

### 3.8 Secrets and permissions

- **Frontend environment variables are public.** Vite writes every `VITE_*` value into the JavaScript bundle. So the frontend holds only `VITE_API_URL`. No AWS keys, ever.
- **Lambda gets permission from its IAM role.** The SAM template creates one role per function. Each role allows only the actions that function uses, on this table and its `GSI1` index:
  - `DonationsFunction`: `GetItem`, `PutItem`, `UpdateItem`, `Query` on the table, `Query` on the index.
  - `RequestsFunction` and `DeliveriesFunction`: the same plus `TransactWriteItems` on the table.
  - `DashboardFunction`: `Query` only (read-only).
  No `Scan`, `DeleteItem`, `DescribeTable` or wildcard (`*`) actions are granted. CloudWatch log writes come from the standard Lambda logging policy created by SAM.
- **Environment variables.** The template sets `TABLE_NAME` and `CORS_ORIGIN` on every function. `AWS_REGION` comes from the Lambda runtime. There are no secrets in environment variables.
- **Local development** uses the in-memory dev store (no AWS at all) or your own AWS profile / `.env` values that never get committed (`.env` is git-ignored).
- **S3** is used only if image upload is built (P2). Then the browser receives a short-lived presigned URL instead of credentials.
- **Amazon Cognito** is P2. Phases 1–3 run in clearly labelled demo mode: anyone with the link can use each role screen. Do not put private data in a public demo deployment.

### 3.9 AWS Amplify Hosting

Amplify builds the frontend from `amplify.yml` (`bun`/`npm install` + `vite build` in `frontend/`) and serves `frontend/dist` over HTTPS with a CDN.
The Amplify app has one environment variable: `VITE_API_URL` = the API Gateway URL.

---

## 4. DynamoDB data model

**Table:** `BlanketRun` (name from `TABLE_NAME`), billing mode `PAY_PER_REQUEST`.

| Attribute | Type | Role |
| --- | --- | --- |
| `PK` | S | Partition key (hash) |
| `SK` | S | Sort key (range) |
| `GSI1PK` | S | GSI1 partition key |
| `GSI1SK` | S | GSI1 sort key |

**GSI1:** name `GSI1`, hash `GSI1PK`, range `GSI1SK`, projection `ALL`.

Infrastructure keys (`PK`, `SK`, `GSI1PK`, `GSI1SK`, `entityType`) are internal. The API strips them from every response.

### 4.1 Donation item

```json
{
  "PK": "DONATION#6f1c2c1e-6a0f-4c55-9a65-0d4a8d0d6f3a",
  "SK": "META",
  "GSI1PK": "DONATION",
  "GSI1SK": "2026-12-17T09:12:00.000Z#6f1c2c1e-6a0f-4c55-9a65-0d4a8d0d6f3a",
  "entityType": "DONATION",
  "id": "6f1c2c1e-6a0f-4c55-9a65-0d4a8d0d6f3a",
  "itemType": "blanket",
  "quantity": 18,
  "available": 10,
  "reserved": 6,
  "delivered": 2,
  "condition": "new",
  "collectionPoint": "Maple Street Library",
  "donorName": "Northside Knitters",
  "notes": "Wool blend, washed and packed in twos.",
  "status": "active",
  "isSample": false,
  "createdAt": "2026-12-17T09:12:00.000Z",
  "updatedAt": "2026-12-17T10:02:11.000Z"
}
```

Rules:

- `itemType` ∈ `blanket | jacket | sweater | winter_kit` (fixed after creation).
- `condition` ∈ `new | gently_used | used`.
- `status` ∈ `active | paused | archived`. Only `active` listings can give stock to requests.
- `quantity` is an integer from 1 to 10 000. **Invariant:** `available + reserved + delivered = quantity`, and every count is ≥ 0.
- Lowering `quantity` below `reserved + delivered` is rejected (422) — this prevents negative stock.
- A listing with `reserved > 0` cannot move to `paused` or `archived` (409 `DONATION_HAS_RESERVATIONS`).
- Updates use optimistic locking: the write succeeds only if `updatedAt` still equals the value the editor loaded. Otherwise 409 `STALE_UPDATE`.
- `isSample: true` marks demo seed data.

### 4.2 Shelter request item

```json
{
  "PK": "REQUEST#0b8a...",
  "SK": "META",
  "GSI1PK": "REQUEST",
  "GSI1SK": "2026-12-17T09:30:00.000Z#0b8a...",
  "entityType": "REQUEST",
  "id": "0b8a...",
  "shelterName": "Riverside Warm Shelter",
  "location": "Riverside East",
  "contactName": "Dana Ruiz",
  "contactEmail": "dana@example.org",
  "priority": "high",
  "items": [
    { "itemType": "blanket", "quantity": 12, "reserved": 12, "assigned": 4, "fulfilled": 2 }
  ],
  "status": "partially_fulfilled",
  "notes": "Night shelter opens at 7 pm.",
  "isSample": true,
  "createdAt": "2026-12-17T09:30:00.000Z",
  "updatedAt": "2026-12-17T11:05:00.000Z"
}
```

Rules:

- `priority` ∈ `low | medium | high | urgent`.
- Per line: `0 ≤ fulfilled + assigned ≤ reserved ≤ quantity`.
- Statuses and who changes them:
  - `pending` — created by a shelter.
  - `approved` — admin calls `PATCH /requests/{id}` with `{ "status": "approved" }` and the `x-admin-key` header. The backend reserves **all** requested units from `active` donations (oldest first). If any item type has too little stock, nothing is reserved and the API returns 409 `INSUFFICIENT_STOCK` with the shortfall.
  - `rejected` — admin calls `PATCH /requests/{id}` with `{ "status": "rejected" }` and the `x-admin-key` header. No stock is reserved.
  - `partially_fulfilled` — at least one unit delivered, not all.
  - `fulfilled` — every line has `fulfilled = quantity`.
  - `partially_fulfilled` and `fulfilled` are set only by delivery completion. Setting them by hand is rejected (409 `INVALID_STATUS_TRANSITION`).
- The request stores its stock allocation (`allocations: [{ donationId, itemType, quantity, assigned, fulfilled }]`), so delivery creation and completion know exactly which donations to update. Per allocation: `0 ≤ fulfilled + assigned ≤ quantity`.
- `contactName`, `contactEmail` and `allocations` are private. No request response returns them (the public shape is `toPublicRequest`). A future admin view can add them once sign-in exists.

### 4.3 Volunteer delivery item

```json
{
  "PK": "DELIVERY#c41d...",
  "SK": "META",
  "GSI1PK": "DELIVERY",
  "GSI1SK": "2026-12-17T11:20:00.000Z#c41d...",
  "entityType": "DELIVERY",
  "id": "c41d...",
  "requestId": "0b8a...",
  "shelterName": "Riverside Warm Shelter",
  "destination": "Riverside East",
  "pickupPoint": "Maple Street Library",
  "items": [
    { "itemType": "blanket", "quantity": 4, "allocations": [{ "donationId": "6f1c...", "quantity": 4 }] }
  ],
  "status": "claimed",
  "claimedBy": { "name": "Maya Khan", "contact": "maya@example.org" },
  "claimedAt": "2026-12-17T11:42:00.000Z",
  "deliveredAt": null,
  "statusHistory": [
    { "status": "available", "at": "2026-12-17T11:20:00.000Z" },
    { "status": "claimed", "at": "2026-12-17T11:42:00.000Z" }
  ],
  "notes": "Ring the side door bell.",
  "isSample": true,
  "createdAt": "2026-12-17T11:20:00.000Z",
  "updatedAt": "2026-12-17T11:42:00.000Z"
}
```

Rules:

- Created by `POST /deliveries` with `{ requestId, items?, notes? }`. Without `items`, the backend takes all reserved-but-unassigned units of that request. With `items: [{ itemType, quantity }]`, it takes only those quantities, which is how a request becomes `partially_fulfilled`. In both cases it sets `assigned` on the request lines and allocations. If nothing is ready to ship, 409 `NOTHING_TO_DELIVER`.
- `pickupPoint` is computed from the collection points of the allocated donations (unique values joined with ` · `).
- Status flow: `available → claimed → picked_up → in_transit → delivered`. Steps cannot be skipped, and `delivered` is final (409 `INVALID_STATUS_TRANSITION`).
- **Claim** (`POST /deliveries/{id}/claim`) is a conditional update: `attribute_exists(PK) AND #status = :availableStatus AND attribute_not_exists(claimedBy)`. Exactly one volunteer wins; all others get 409 `DELIVERY_ALREADY_CLAIMED`. Because DynamoDB rejects null values in `attribute_not_exists`, the stored delivery omits `claimedBy`/`claimedAt`/`deliveredAt` until they are set; the API adds `null` back in responses. The claim also writes a private `claimToken`; the API returns `{ delivery, claimToken }` once and never returns the token in any delivery shape.
- **Status update** (`PATCH /deliveries/{id}/status`) is a conditional update on `status` and `updatedAt`. It requires `volunteerName` (case-insensitive match against the claimer) and `claimToken` (constant-time match against the stored token). A missing name or token returns 422; a wrong name or token returns 403 `NOT_YOUR_DELIVERY`. Legacy deliveries without a stored token cannot be moved.
- **Delivered** runs one transaction: set delivery `delivered`; for each allocation, donation `reserved -= q`, `delivered += q`; for each line, request `assigned -= q`, `fulfilled += q`; recompute request status (`fulfilled` when all lines are complete, else `partially_fulfilled`).
- `statusHistory` and `claimedBy.contact` are private and are omitted from every delivery response.

### 4.4 Activity item

```json
{
  "PK": "ACTIVITY",
  "SK": "2026-12-17T11:42:00.000Z#9f2e...",
  "entityType": "ACTIVITY",
  "id": "9f2e...",
  "type": "delivery.claimed",
  "message": "Maya Khan claimed a delivery to Riverside Warm Shelter.",
  "actor": "Maya Khan",
  "meta": { "deliveryId": "c41d..." },
  "isSample": true,
  "createdAt": "2026-12-17T11:42:00.000Z"
}
```

Activity types: `donation.created`, `donation.updated`, `request.created`, `request.approved`, `request.rejected`, `delivery.created`, `delivery.claimed`, `delivery.status_changed`, `delivery.delivered`.
Activity writes are best-effort: a failure is logged and does not fail the main request.

---

## 5. API contract

### 5.1 Conventions

- Base URL: `VITE_API_URL` (API Gateway URL in production, `/api` through the Vite proxy in development).
- All requests and responses are JSON (`content-type: application/json`).
- Request body limit: 64 KB.
- IDs are UUID v4 strings. Timestamps are ISO 8601 UTC strings.
- Errors use one envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields need attention.",
    "details": { "quantity": "Quantity must be a whole number from 1 to 10000." }
  }
}
```

| Status | Code | When |
| --- | --- | --- |
| 400 | `INVALID_REQUEST` | Malformed JSON, body too large, bad query parameter |
| 403 | `NOT_YOUR_DELIVERY` | Volunteer name or claim token does not match the claimer |
| 403 | `ADMIN_REQUIRED` | Admin action called without a valid `x-admin-key` header |
| 403 | `ADMIN_NOT_CONFIGURED` | Server has no admin key configured (fail closed) |
| 404 | `NOT_FOUND` | Unknown route or unknown id |
| 409 | `STALE_UPDATE` | Donation was changed by someone else since it was loaded |
| 409 | `DONATION_HAS_RESERVATIONS` | Trying to pause or archive a listing with reserved stock |
| 409 | `DELIVERY_ALREADY_CLAIMED` | Another volunteer claimed the delivery first |
| 409 | `INVALID_STATUS_TRANSITION` | Status change not allowed from the current state |
| 409 | `INSUFFICIENT_STOCK` | Approval needs more stock than is available |
| 409 | `NOTHING_TO_DELIVER` | Request has no reserved, unassigned units |
| 409 | `INVENTORY_MISMATCH` | Stored stock does not match a delivery; nothing was changed |
| 422 | `VALIDATION_ERROR` | Field rules failed; `details` has one message per field |
| 500 | `INTERNAL_ERROR` | Unexpected server error (details are logged, not returned) |

### 5.2 Endpoints

#### `GET /health`
Returns `200 { "status": "ok" }`. Used by the local server and by smoke tests.

#### `GET /donations?status=&itemType=`
Returns all donations, newest first. Optional filters must be valid enum values (else 400).

```json
{
  "donations": [ { "id": "...", "itemType": "blanket", "quantity": 18, "available": 10, "reserved": 6, "delivered": 2, "...": "..." } ],
  "count": 1,
  "summary": { "totalListings": 6, "activeListings": 4, "itemsTotal": 120, "itemsAvailable": 86, "itemsReserved": 22, "itemsDelivered": 12 }
}
```

`summary` always covers **all** donations, not only the filtered list. `itemsAvailable` counts only `active` listings, because paused and archived listings cannot give stock to requests. `itemsReserved` and `itemsDelivered` cover every listing.

#### `POST /donations`
Request:

```json
{
  "itemType": "blanket",
  "quantity": 18,
  "condition": "new",
  "collectionPoint": "Maple Street Library",
  "donorName": "Northside Knitters",
  "notes": "Wool blend, washed and packed in twos."
}
```

- Required: `itemType`, `quantity`, `condition`, `collectionPoint`, `donorName`. Optional: `notes`, `status` (default `active`).
- `201 { "donation": { ... } }`. New listing starts with `available = quantity`, `reserved = 0`, `delivered = 0`.

#### `PATCH /donations/{id}`
Request: any of `{ "quantity", "condition", "collectionPoint", "donorName", "notes", "status", "updatedAt" }`.
`itemType` cannot change. Send `updatedAt` from the copy you loaded for optimistic locking; if omitted, the update is applied without the stale check (Phase 2 UI always sends it; the Phase 1 UI sends it too).

- `200 { "donation": { ... } }`
- `404 NOT_FOUND`, `422 VALIDATION_ERROR` (including reducing `quantity` below reserved + delivered), `409 DONATION_HAS_RESERVATIONS`, `409 STALE_UPDATE`.

#### `GET /requests?status=`
```json
{
  "requests": [
    {
      "id": "...", "shelterName": "Riverside Warm Shelter", "location": "Riverside East",
      "priority": "high", "status": "approved",
      "items": [ { "itemType": "blanket", "quantity": 12, "reserved": 12, "assigned": 4, "fulfilled": 2 } ],
      "notes": "...", "isSample": true, "createdAt": "...", "updatedAt": "..."
    }
  ],
  "count": 1
}
```
`contactName`, `contactEmail`, `allocations` are never returned by the list endpoint.

#### `POST /requests`
Request: `{ "shelterName", "location", "contactName", "contactEmail", "priority", "items": [{ "itemType", "quantity" }], "notes"? }`.
`items` has 1–10 lines; lines with the same `itemType` are merged. New request: `status = "pending"`. `201 { "request": { ... } }`.

#### `PATCH /requests/{id}`
Admin only (needs the `x-admin-key` header). Request: `{ "status": "approved" }` or `{ "status": "rejected" }` (the only transitions allowed by hand) or editable fields `{ "priority", "notes" }`. Priority/notes may be combined with an approval.
- Approve: reserves stock from active donations (oldest first) in one transaction. `200 { "request": { ... } }`.
- Reject: no stock is reserved. `200 { "request": { ... } }`.
- Insufficient stock: `409 INSUFFICIENT_STOCK` with `details.shortfall: [{ "itemType", "needed", "available" }]`; nothing is reserved.
- Approving a request that is not `pending`, or sending `status: "partially_fulfilled"` / `"fulfilled"`: `409 INVALID_STATUS_TRANSITION`.
- `404 NOT_FOUND` for an unknown request.

#### `GET /deliveries?status=`
```json
{
  "deliveries": [
    {
      "id": "...", "requestId": "...", "shelterName": "Riverside Warm Shelter",
      "destination": "Riverside East", "pickupPoint": "Maple Street Library",
      "items": [ { "itemType": "blanket", "quantity": 4 } ],
      "status": "available", "claimedBy": null, "claimedAt": null, "deliveredAt": null,
      "notes": "...", "isSample": true, "createdAt": "...", "updatedAt": "..."
    }
  ],
  "count": 1
}
```
`claimedBy.contact` and `statusHistory` are omitted from this list. (`claimedBy.name` is shown so volunteers can see who is on a route.)

#### `POST /deliveries`
Request: `{ "requestId": "...", "items"?: [{ "itemType", "quantity" }], "notes"?: "..." }`.
- Without `items`: ships every reserved unit that is not already in an open delivery.
- With `items` (1–10 lines): ships only those quantities. A quantity above the deliverable amount returns 422.
- The delivery starts as `available`; the request's `assigned` counts are raised in the same transaction. `201 { "delivery": { ... } }`.
- Errors: `404 NOT_FOUND`, `409 NOTHING_TO_DELIVER`, `409 INVALID_STATUS_TRANSITION` (request not approved or partially fulfilled).

#### `POST /deliveries/{id}/claim`
Request: `{ "volunteerName": "Maya Khan", "volunteerContact"?: "maya@example.org" }`.
- `200 { "delivery": { ... }, "claimToken": "..." }` with `status = "claimed"` and `claimedBy`. The `claimToken` is returned once and is never part of any delivery shape.
- `409 DELIVERY_ALREADY_CLAIMED` if someone else claimed it first.
- `409 INVALID_STATUS_TRANSITION` if the delivery already moved past `available`.

#### `PATCH /deliveries/{id}/status`
Request: `{ "status": "picked_up" | "in_transit" | "delivered", "volunteerName": "...", "claimToken": "..." }`. `volunteerName` is matched case-insensitively against the claimer; `claimToken` is matched in constant time against the stored token. Missing name or token returns 422; a wrong name or token returns 403 `NOT_YOUR_DELIVERY`.
One step at a time: `claimed → picked_up → in_transit → delivered`. Sending `claimed` or `available` is a 422 validation error.
- `200 { "delivery": { ... } }`.
- `409 INVALID_STATUS_TRANSITION` (skipped step, unclaimed delivery, or already delivered), `403 NOT_YOUR_DELIVERY` (when `volunteerName` is given and differs from the claimer), `404 NOT_FOUND`.

#### `GET /dashboard/stats`
```json
{
  "totals": {
    "donations": 6, "itemsTotal": 120, "itemsAvailable": 86, "itemsReserved": 22, "itemsDelivered": 12,
    "requests": 5, "requestsPending": 2, "requestsApproved": 1, "requestsPartiallyFulfilled": 1, "requestsFulfilled": 1, "requestsRejected": 1,
    "deliveries": 4, "deliveriesAvailable": 1, "deliveriesInProgress": 1, "deliveriesCompleted": 2,
    "sheltersServed": 2
  },
  "volunteers": { "active": 2 },
  "byItemType": [ { "itemType": "blanket", "collected": 60, "available": 44, "reserved": 10, "delivered": 6, "requested": 30 } ],
  "recentActivity": [ { "id": "...", "type": "donation.created", "message": "...", "actor": "...", "createdAt": "..." } ],
  "containsSampleData": true
}
```

- `itemsAvailable` and `byItemType[].available` count only `active` listings.
- `deliveriesInProgress` counts `claimed`, `picked_up` and `in_transit`; `volunteers.active` counts distinct volunteers with at least one delivery in progress.
- `sheltersServed` counts distinct shelter names with at least one fulfilled unit (`line.fulfilled > 0`).
- `byItemType[].requested` sums requested quantities across all requests (any status).
- `recentActivity` holds the 8 newest activity entries; `containsSampleData` is true if any record or activity is marked `isSample`.

---

## 6. Security checklist

- No AWS credentials, tokens or secrets in frontend code or in git. `.env` is ignored; `.env.example` has placeholders only.
- All input is validated on the server: types, enum values, integer ranges, string length caps, control characters removed, whitespace trimmed.
- Request bodies are size-limited and JSON parsing errors return 400, never a stack trace.
- DynamoDB keys and values use expression placeholders (`#name`, `:value`); no user input is concatenated into expressions.
- Unknown errors return a generic message with a request id; details go to CloudWatch Logs only.
- IAM role is scoped to the one table and its index.
- Private contacts are not returned in public list responses.
- Demo-mode auth boundary (not production security): admin actions need the `x-admin-key` header; the server fails closed when `ADMIN_KEY` is unset. Volunteer identity uses a private claim token returned once at claim time and required (with the claimer's name) for every later status update. Amazon Cognito sign-in is not built yet.
- API Gateway stage throttling is set in the template (10 requests/second, burst 20) to limit abuse and runaway cost.
- CORS defaults to `*` for the first deploy; set `CorsOrigin` to the Amplify URL before sharing the link.

---

## 7. Testing strategy

| Area | Tool | Runs without AWS? |
| --- | --- | --- |
| Domain rules: inventory, requests, deliveries (validation, stock reservation, status flow, claim rules, completion) | vitest against pure `domain/` functions | Yes |
| API routes and full workflow via the router with `MemoryStore` (includes the racing-claims test: one 200, one 409) | vitest (`api.test.mjs`, `workflow.test.mjs`) | Yes |
| `DynamoStore` command construction: keys, condition expressions, claim condition, null-attribute stripping, transactions, GSI queries, pagination, error mapping | vitest with a stub DocumentClient (no network) | Yes |
| Lambda entry bundling | esbuild (`npm run bundle:api`) | Yes |
| Full workflow against a live API (local or AWS), including duplicate-claim 409 | PowerShell `scripts/smoke-test.ps1` | Local: yes. AWS: no — needs a deployed stack |
| Real AWS deployment (DynamoDB conditional writes, transactions, HTTP API, Lambda, Amplify) | manual steps in README + `smoke-test.ps1` | No — needs AWS credentials and SAM CLI |

The `MemoryStore` is for local development and tests only. Production always uses `DynamoStore`, which sends real commands to DynamoDB through AWS SDK v3.
