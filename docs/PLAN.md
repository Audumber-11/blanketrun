# BlanketRun — Four-Day Implementation Plan

Event: **Winter Hacks by WeMakeDevs × AWS Builder Center**, December 17–20, 2026.

## Principles

- Build in small working phases. Each phase ends with a running app, green checks and an honest status note.
- AWS is real: the Lambda, API Gateway and DynamoDB code is the production code path. Local dev swaps only the storage adapter.
- P0 first: landing page, donation inventory, shelter requests, volunteer claim, AWS backend.
- P1 next: admin stats, responsive polish, seed data, impact page.
- P2 last, only if P0 and P1 are solid: Cognito sign-in, maps, image uploads, AI helpers.

## Priority map

| Priority | Feature | Phase |
| --- | --- | --- |
| P0 | AWS backend (SAM template, Lambda handlers, DynamoStore, HTTP API) | 1–2 (built; deploy Day 4) |
| P0 | Donation inventory (API + donor UI, no negative stock, status updates) | 1 |
| P0 | Landing page | 1 |
| P0 | Shelter requests (create, approve, progress) | 2 (API done; UI next) |
| P0 | Volunteer deliveries (create, list, claim with conditional write, status flow) | 2 (API done; UI next) |
| P1 | Admin dashboard (stats, activity, category breakdown, charts) | 3 |
| P1 | Impact page with clearly labelled sample data | 3 |
| P1 | Seed script and local demo data | 3 |
| P1 | Responsive and accessibility pass, empty/loading/success/error states | 1–3 |
| P1 | Tests for inventory validation and duplicate claims | 1–2 |
| P2 | Authentication with Cognito (only if reliable in the time left) | 4 (optional) |
| P2 | Image uploads with S3 presigned URLs | not planned |
| P2 | Maps for pickup and drop-off | not planned |
| P2 | AI helpers (e.g., matching suggestions) | not planned |

## Day 1 — Dec 17: Foundation and donation inventory (Phase 0 + Phase 1)

**Goal:** a running vertical slice: landing page → demo entry → donor inventory → API → store.

1. Write `docs/ARCHITECTURE.md` (structure, diagram, data model, API contract) and this plan.
2. Scaffold the monorepo: root scripts, `frontend/` (React, Vite, TypeScript, Tailwind v4), `backend/` (Node 20 ESM, vitest).
3. Backend core: router, error envelope, validation helpers, DynamoDB key helpers, `MemoryStore`, `DynamoStore`, `handler.mjs`, local HTTP server.
4. Donations module: domain rules (validation, stock invariants, status rules), `GET/POST /donations`, `PATCH /donations/{id}`, `GET /health`, `GET /dashboard/stats` (donation totals only).
5. AWS SAM template: DynamoDB table with GSI1, Lambda function, HTTP API routes, least-privilege IAM role, CORS.
6. Frontend: design tokens, UI primitives, landing page, `/app` demo role entry, donor inventory page (summary, filters, list, add/edit modal, status actions, all states).
7. Tests: inventory validation and stock rules; store optimistic locking; API route behaviour.
8. Check: typecheck, production build, tests, local API smoke test.

**Done when:** the landing page builds, the donor inventory page creates, edits and updates donations through the local API, and all tests pass.

## Day 2 — Dec 18: Shelter requests and volunteer deliveries (Phase 2)

**Goal:** the full workflow: shelter asks → admin approves (stock reserved) → volunteer claims → delivers.

1. Request domain and routes: `GET/POST /requests`, `PATCH /requests/{id}` (approve with FIFO stock reservation in a transaction, shortfall error).
2. Delivery domain and routes: `GET/POST /deliveries`, `POST /deliveries/{id}/claim` (conditional write), `PATCH /deliveries/{id}/status` (step checks; `delivered` transaction updates donations and requests).
3. Activity log entries for each step.
4. Tests: duplicate claim (two volunteers at once → exactly one wins), claim on non-available delivery, invalid status jumps, delivery completion updates stock and request status, approval with insufficient stock.
5. DynamoStore claim and transaction commands verified with a stub DocumentClient (condition expressions, transaction items, error mapping). Real DynamoDB behaviour is verified on Day 4.
6. Frontend: shelter request page (create request, statuses, progress, available stock), volunteer dashboard (available deliveries, claim, status buttons), admin request approval in a simple screen (moved into the admin dashboard on Day 3).

**Done when:** a request can be approved, a delivery claimed by one volunteer only, and marked delivered; donation and request numbers change correctly.

## Day 3 — Dec 19: Admin dashboard, impact page, seed data, polish (Phase 3)

**Goal:** the demo tells a complete story and looks finished on phone and laptop.

1. Admin dashboard: total donations, items available, pending requests, active volunteers, completed deliveries, category breakdown chart, recent activity.
2. Update `GET /dashboard/stats` with full numbers; landing hero stats wired to live data (sample label when sample data is present).
3. Impact page: essentials collected, items delivered, shelters served, deliveries completed, with a visible "Sample data" label for seeded rows.
4. Seed script (`scripts/seed.mjs`) for DynamoDB, and local demo seed for the dev server; every seeded record has `isSample: true`.
5. Role entry page links all four roles; navigation between role screens.
6. Polish: mobile layouts, keyboard navigation, focus states, contrast check, reduced-motion support, empty/loading/success/error states, 404 page.
7. README update with run, test and demo steps.

**Done when:** all six P0/P1 features work end to end locally, tests pass, build passes, and the demo can be presented from the seeded local app or the deployed app.

## Day 4 — Dec 20: Deploy, verify on AWS, submit (Phase 4)

**Goal:** a live URL that uses real AWS services, tested by hand.

1. Deploy backend with AWS SAM: `sam build && sam deploy --guided` (DynamoDB table, Lambda, HTTP API, IAM role).
2. Deploy frontend with AWS Amplify Hosting using `amplify.yml`, set `VITE_API_URL` to the API Gateway URL, set `CORS_ORIGIN` to the Amplify domain.
3. Seed demo data into the real DynamoDB table and run smoke tests against the live API: create donation, create request, approve, create delivery, claim twice (second must fail with 409), deliver, check stats.
4. Optional P2: Cognito sign-in and JWT authorizer only if steps 1–3 are done with time to spare.
5. Finish README (live URL, screenshots, architecture, what was tested), record a 2–3 minute demo video, submit to the hackathon.

**Done when:** the live site performs the full workflow against real AWS services, and the README states exactly what was verified.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| No AWS credentials available on the build machine | Build and test locally; keep deployment steps exact and short; deploy as soon as credentials exist (Day 4, or earlier if provided) |
| No Node.js or npm on the build machine | Use the bundled Bun runtime for local installs, checks and tests; keep every script npm-compatible |
| Scope too large for four days | Follow P0 → P1 → P2 strictly; skip P2 extras without guilt |
| Demo data mistaken for real impact | Every seeded record has `isSample: true`; landing and impact pages show a "Sample data" label |
| Double claim race at demo time | Conditional write in DynamoDB; covered by tests; verify live on Day 4 |
| AWS bill surprises | Pay-per-request DynamoDB, HTTP API, Lambda free tier; set a small budget alarm on Day 4 |

## Demo script (target, Day 4)

1. Landing page: problem, how it works, sample impact numbers, open the demo.
2. Donor: add a new blanket donation, edit it, pause and reactivate it. Show stock totals.
3. Shelter: create an urgent request, show it as pending; admin approves it and stock moves from available to reserved.
4. Admin: create the delivery; the volunteer dashboard shows it as available.
5. Volunteer: open two browser tabs, claim in both; one succeeds, the other gets "already claimed".
6. Volunteer: picked up → in transit → delivered. Donation counts move from reserved to delivered; request becomes fulfilled.
7. Admin dashboard and impact page show updated totals and recent activity, with sample data labelled.
