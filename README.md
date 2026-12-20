# BlanketRun

**Every blanket finds someone who needs it.**

BlanketRun coordinates donated winter essentials (blankets, jackets, sweaters and winter kits)
between donors, collection points, volunteers, shelters and admins.

Built for **Winter Hacks by WeMakeDevs × AWS Builder Center**, December 17–20, 2026.

---

## Live deployment

| Part | URL / value |
| --- | --- |
| Frontend (AWS Amplify Hosting) | https://main.d1g4cvqgr495hj.amplifyapp.com |
| Backend API (API Gateway HTTP API) | https://9543d47wg2.execute-api.ap-south-1.amazonaws.com |
| Region | `ap-south-1` (Asia Pacific, Mumbai) |
| CloudFormation stack | `blanketrun` |
| DynamoDB table | `BlanketRun` |

The backend is deployed with AWS SAM. The frontend is a static build (with `VITE_API_URL` set
to the API URL) uploaded to Amplify Hosting. Amplify has an SPA rewrite rule so that deep
links such as `/app/requests` load the app.

---

## Status (updated December 17, 2026)

| Phase | Scope | Status |
| --- | --- | --- |
| Phase 0 | Docs: structure, architecture diagram, data model, API contract, four-day plan | Done — [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/PLAN.md`](docs/PLAN.md) |
| Phase 1 | Foundation, donations API, landing page, donor inventory UI, inventory tests | Built and checked locally |
| Phase 2 — backend | Shelter requests, stock reservation, request rejection, deliveries, volunteer claim with a DynamoDB conditional write and private claim token, status flow, dashboard stats, four Lambda handlers, full SAM template, tests | Built and tested locally. **Not deployed to AWS yet.** |
| Phase 2 — screens | Shelter requests, volunteer delivery claim and status flow, admin dashboard | Built and typechecked locally. |
| Phase 3 | Admin dashboard, landing page with donation categories and trust section, demo data label, polish | Built locally. |
| Phase 4 | Deploy to AWS (SAM + Amplify Hosting), live smoke tests, submission | Planned |

### What is verified, and what is not

- **Verified locally:**
  - 144 backend tests pass (`npm test`): donation, request and delivery rules; request rejection; admin and volunteer access control; API routes; the duplicate-claim rule; DynamoDB command construction with a stub client.
  - Frontend typecheck and production build pass.
  - All four Lambda handlers bundle with esbuild (imports and syntax resolve for Node.js 20).
  - `backend/template.yaml` parses as YAML and defines every AWS resource listed below.
  - `backend/scripts/smoke-test.ps1` passes against the **local** API: donate → request → approve (stock reserved) → delivery → claim → second claim gets 409 → skipped status step gets 409 → picked up → in transit → delivered → stock and request totals update → stats.
  - Shelter, volunteer and admin screens are built and typecheck.
- **Not verified yet: real AWS.** No AWS account, AWS CLI, SAM CLI, Docker or Node.js/npm were available on the build machine. **`sam build`, `sam deploy` and every AWS test below have not been run.** `DynamoStore` tests check the commands we send, not real DynamoDB. Run the deployment steps on a machine with the tools to verify real conditional writes and transactions.
- **Local checks used Bun 1.4.2** (bundled with Freebuff) because `node` and `npm` are not installed on this machine. Every script is a normal npm script. A `bun.lock` exists; run `npm install` with Node 20+ to create `package-lock.json` for Amplify.
- **Authentication is demo mode only.** Admin actions need an admin access key that the server checks on every call (`x-admin-key` header). Volunteer identity uses a private claim token returned once at claim time. Amazon Cognito sign-in is not built yet.

---

## Two ways to run: local development vs real AWS

These modes are separate. The local server is for development only. It is **not** in the SAM template and is never deployed.

| | Local development | Real AWS backend |
| --- | --- | --- |
| Purpose | Fast local work and tests | Production / demo |
| Storage | `MemoryStore` (in memory, wiped on restart) | Amazon DynamoDB table `BlanketRun` |
| Server | `backend/local/server.mjs` on `http://127.0.0.1:8787` | Four AWS Lambda functions behind an API Gateway HTTP API |
| Code path | `src/app.mjs` router + domain + routes | Same router + domain + routes; `src/lambda.mjs` and `src/handlers/*.mjs` plug in `DynamoStore` |
| AWS account needed | No | Yes |
| Created by SAM | No | Yes — `backend/template.yaml` |
| Frontend base URL (`VITE_API_URL`) | `/api` (Vite dev proxy to the local server) | API Gateway URL from the `ApiUrl` output |

- The Lambda handlers import **only** `DynamoStore`. `MemoryStore` is imported by `local/server.mjs` and tests only.
- `local/server.mjs` can optionally use DynamoDB when `DYNAMODB_ENDPOINT` is set, but the default local mode never touches AWS.

---

## Features

### Working now — backend (runs locally; deploy steps below)

- **Donations** — `GET/POST /donations`, `PATCH /donations/{id}`. No negative stock, stock invariant, pause/archive rules, optimistic locking (409 on stale edits).
- **Shelter requests** — `GET/POST /requests`, `PATCH /requests/{id}`. Approval reserves stock oldest-first inside one transaction; short stock returns 409 `INSUFFICIENT_STOCK` and reserves nothing. A pending request can also be rejected (no stock reserved). Requests become `partially_fulfilled` / `fulfilled` only through deliveries.
- **Deliveries** — `GET/POST /deliveries` (all ready units, or a partial list), `POST /deliveries/{id}/claim`, `PATCH /deliveries/{id}/status`. Claim uses a DynamoDB conditional write so only one of two racing volunteers wins, and returns a private claim token. Status flow: `available → claimed → picked_up → in_transit → delivered`. Status updates need the claimer's name (case-insensitive) and the private claim token. Completion moves stock from reserved to delivered in one transaction and updates the request.
- **Dashboard stats** — `GET /dashboard/stats` with donation, request, delivery, volunteer and per-item totals (including rejected requests) plus a recent activity feed.
- **Health** — `GET /health`.
- **Admin access key** — admin actions (approve, reject, create delivery) need the `x-admin-key` header. The server fails closed when no key is configured.
- **AWS SAM template** — DynamoDB table, HTTP API with CORS and throttling, four least-privilege Lambda functions.

### Working now — frontend

- **Landing page** — hero, donation categories, problem, how it works, role sections, trust and safety, clearly labelled sample impact figures.
- **Demo role picker** (`/app`) — Donor, Shelter, Volunteer and Admin all link to live screens.
- **Donation inventory** (`/app/donations`) — summary cards, filters, search, add/edit dialog, pause/reactivate, empty/loading/error/success states. "Items ready to give" counts only active listings.
- **Shelter requests** (`/app/requests`) — create a request, view its status.
- **Volunteer deliveries** (`/app/deliveries`) — claim a route, move it through the status flow with the private claim token stored in this browser.
- **Admin dashboard** (`/app/admin`) — overview cards, impact section, request management (approve, reject, create delivery), donation table, delivery management, recent activity. Needs the admin access key.

### Coming next

- Amazon Cognito sign-in (replacing the demo admin key and open volunteer identity).
- AWS deployment with SAM and Amplify Hosting (Day 4).

---

## AWS resources defined in `backend/template.yaml`

| Resource | Type | Details |
| --- | --- | --- |
| `BlanketRunTable` | DynamoDB table | Single table, `PK`/`SK`, index `GSI1`, `PAY_PER_REQUEST` (on-demand), point-in-time recovery off, `DeletionPolicy: Delete` so `sam delete` removes it |
| `HttpApi` | API Gateway HTTP API | Stage `$default`, CORS (`AllowOrigins` = `CorsOrigin` parameter, methods `GET/POST/PATCH/OPTIONS`, header `content-type`), throttle 10 req/s with burst 20 |
| `DonationsFunction` | Lambda, Node.js 20, arm64, 256 MB, 10 s | `GET/POST /donations`, `PATCH /donations/{id}` |
| `RequestsFunction` | Lambda, Node.js 20, arm64 | `GET/POST /requests`, `PATCH /requests/{id}` |
| `DeliveriesFunction` | Lambda, Node.js 20, arm64 | `GET/POST /deliveries`, `POST /deliveries/{id}/claim`, `PATCH /deliveries/{id}/status` |
| `DashboardFunction` | Lambda, Node.js 20, arm64 | `GET /health`, `GET /dashboard/stats` |

**Environment variables on every function** (set by the template): `TABLE_NAME` (table name), `CORS_ORIGIN` (allowed browser origin). `AWS_REGION` is provided by Lambda automatically.

**IAM (least privilege)** — each function has its own role:

| Function | On the table | On `GSI1` |
| --- | --- | --- |
| Donations | `GetItem`, `PutItem`, `UpdateItem`, `Query` | `Query` |
| Requests | `GetItem`, `PutItem`, `UpdateItem`, `Query`, `TransactWriteItems` | `Query` |
| Deliveries | `GetItem`, `PutItem`, `UpdateItem`, `Query`, `TransactWriteItems` | `Query` |
| Dashboard | `Query` only (read-only) | `Query` |

CloudWatch Logs permission comes from the standard Lambda logging policy created by SAM.

**Outputs:** `ApiUrl` (use as `VITE_API_URL`), `TableName`, `Region`.

---

## Repository layout

```text
.
├── amplify.yml              # Amplify Hosting build spec
├── docs/                    # ARCHITECTURE.md, PLAN.md
├── frontend/                # React + Vite + Tailwind app
│   ├── src/pages/           # Landing, AppHome, DonorInventory, NotFound
│   ├── src/features/        # donations (hook, form, card), landing visual
│   ├── src/components/      # ui primitives, layout
│   └── src/lib/             # api client (VITE_API_URL), labels, types
└── backend/
    ├── src/handlers/        # donations.mjs, requests.mjs, deliveries.mjs, dashboard.mjs (Lambda entries)
    ├── src/lambda.mjs       # Lambda factory: API Gateway event -> router + DynamoStore
    ├── src/app.mjs          # router (no AWS imports)
    ├── src/domain/          # pure rules: inventory, requests, deliveries
    ├── src/routes/          # HTTP handlers
    ├── src/store/           # dynamoStore (production), memoryStore (local/tests), keys
    ├── local/server.mjs     # local dev API on 127.0.0.1:8787 (NOT deployed)
    ├── scripts/             # seed.mjs, bundle.mjs, smoke-test.ps1
    ├── test/                # vitest suites
    └── template.yaml        # AWS SAM template (all AWS resources)
```

---

## Run locally

**Requirements:** Node.js 20 or newer with npm. No AWS account is needed.

```powershell
# 1. Install dependencies (root npm workspaces)
npm install

# 2. Optional: create local env files
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env

# 3. Start the local API (terminal 1) -> http://127.0.0.1:8787
npm run dev:api

# 4. Start the web app (terminal 2) -> http://127.0.0.1:5173
npm run dev:web
```

Open <http://127.0.0.1:5173>. Donor inventory: `/app/donations`.

How local mode works:

- `backend/local/server.mjs` runs the same router as the Lambda functions, with `MemoryStore` seeded with 6 sample donations (`isSample: true`). Data resets on restart. Set `SEED_DEMO_DATA=false` in `backend/.env` to start empty.
- Vite proxies `/api/*` to `http://127.0.0.1:8787/*`. No CORS setup is needed locally.
- Test the whole API workflow locally with PowerShell:

  ```powershell
  cd backend
  .\scripts\smoke-test.ps1 -ApiUrl "http://127.0.0.1:8787"
  ```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:api` | Start the local API server on `127.0.0.1:8787` (MemoryStore) |
| `npm run dev:web` | Start the Vite dev server on `127.0.0.1:5173` |
| `npm run build` | Typecheck and build the frontend into `frontend/dist` |
| `npm run typecheck` | TypeScript check only |
| `npm test` | Run backend tests with Vitest |
| `npm run bundle:api` | Bundle the four Lambda entries with esbuild (checks imports and syntax) |
| `npm run seed --workspace backend` | Write sample donations to DynamoDB (needs AWS credentials) |
| `npm run deploy --workspace backend` | `sam build && sam deploy --guided` (needs AWS SAM CLI) |
| `.\backend\scripts\smoke-test.ps1 -ApiUrl <url>` | Run the full workflow against any live API (local or AWS) |

### Environment variables

`frontend/.env.example` (public values only — Vite puts every `VITE_*` value into the browser bundle):

| Variable | Local default | Production |
| --- | --- | --- |
| `VITE_API_URL` | `/api` (Vite proxy) | API Gateway URL from the SAM `ApiUrl` output (no trailing slash) |

`backend/.env.example` (never commit `backend/.env`):

| Variable | Default | Used by |
| --- | --- | --- |
| `TABLE_NAME` | `BlanketRun` | Lambda, local server (DynamoStore mode), seed script |
| `AWS_REGION` | `us-east-1` | Lambda, local server, seed script |
| `CORS_ORIGIN` | `*` | Lambda response header; matches the HTTP API CORS setting |
| `LOCAL_PORT` | `8787` | Local API server |
| `SEED_DEMO_DATA` | `true` | Local API server (MemoryStore only) |
| `DYNAMODB_ENDPOINT` | unset | Optional: local server against a DynamoDB-compatible endpoint |

In production, AWS credentials come from the Lambda IAM role created by the template. There are no AWS keys in code.

---

## Tests

```powershell
cd backend
npm test        # or: npm test --workspace backend from the root
```

| Suite | Covers |
| --- | --- |
| `test/inventory.test.mjs` | Donation validation and stock rules: `available + reserved + delivered = quantity`, no negative stock, quantity below reserved + delivered rejected, pause/archive blocked while reserved, active-only available stock. |
| `test/requests.test.mjs` | Request validation (fields, email, priority, 1–10 lines, duplicate-line merge, limits), oldest-first stock reservation, paused/archived stock skipped, shortfall error with nothing reserved, input immutability, public shape hides contacts and allocations. |
| `test/deliveries.test.mjs` | Delivery planning (full and partial), pickup point, claim validation, duplicate claim rejected, status flow order and skipped steps, wrong volunteer 403, completion moving reserved stock to delivered and setting `partially_fulfilled` / `fulfilled`, mismatch guard. |
| `test/workflow.test.mjs` | Full API workflow through the router: donate → request → approve → delivery → claim → duplicate claim blocked → status steps → stats; approval shortfall reserves nothing; FIFO reservation; partial deliveries; route groups for separate Lambda functions. |
| `test/api.test.mjs` | Router behaviour: 400/404/405/409/422/500 envelope, CORS header, donation CRUD, optimistic locking, filters, dashboard shape. |
| `test/dynamoStore.test.mjs` | Production DynamoDB adapter with a stub DocumentClient: single-table keys, create-only conditions, GSI1 queries with pagination, optimistic locks, **claim condition** (`#status = :availableStatus AND attribute_not_exists(claimedBy)`), null-attribute stripping, approval/delivery/completion transactions, cancellation error mapping, activity keys. |

**Important:** `dynamoStore.test.mjs` verifies the commands the adapter builds. It does not call AWS. Real DynamoDB conditional writes and transactions are verified by the deployment smoke test below.

---

## Deploy to AWS on Windows (PowerShell)

> **Not run yet.** These steps are written for a Windows machine with the tools below. Nothing in this section has been executed from the build machine.

### Prerequisites

Open **PowerShell** (Windows PowerShell 5.1 or PowerShell 7). Install:

```powershell
# AWS CLI v2
winget install --id Amazon.AWSCLI -e
# AWS SAM CLI
winget install --id Amazon.SAM-CLI -e
# Node.js 20 LTS (needs npm 10+)
winget install --id OpenJS.NodeJS.LTS -e
```

Close and reopen PowerShell, then check:

```powershell
aws --version
sam --version
node --version
npm --version
```

Notes:

- Docker is **not** needed for `sam build` and `sam deploy` here (plain JavaScript, no native packages). Only `sam local` would need Docker.
- You need an AWS account and permissions to create CloudFormation stacks, Lambda functions, IAM roles, an API Gateway HTTP API and a DynamoDB table.

### 1. Configure AWS credentials (once)

Use an IAM user with programmatic access (for example `cli-admin-user` with `AdministratorAccess`).
Never put keys in code or `.env` files, and never commit `~/.aws/credentials`.

```powershell
aws configure
# Enter: Access key ID, Secret access key, Default region (for example us-east-1), Output format: json
# Or with SSO: aws sso login --profile your-profile ; $env:AWS_PROFILE = "your-profile"

aws sts get-caller-identity
```

Check that the account id is the one you expect.

> **Region note:** this project is deployed in `ap-south-1` (Mumbai), because the AWS account is
> pinned to that home region. New AWS project accounts (created at settings.aws.com) deny other
> regions with an explicit deny in a service control policy. Use the account's home region in
> `aws configure`, in `samconfig.toml` and in every command below.

### 2. Install backend dependencies

```powershell
cd backend
npm install
```

### 3. Build the SAM application

```powershell
sam build
```

SAM installs the Lambda runtime dependencies from `src/package.json` and writes the build output to `backend/.aws-sam/build/`. The four functions share the `src/` folder and each has its own handler file (`handlers/donations.handler`, `handlers/requests.handler`, `handlers/deliveries.handler`, `handlers/dashboard.handler`).

### 4. Deploy with guided setup

```powershell
sam deploy --guided
```

Suggested answers:

| Prompt | Answer |
| --- | --- |
| Stack Name | `blanketrun` |
| AWS Region | your region, for example `us-east-1` |
| Parameter TableName | `BlanketRun` (press Enter) |
| Parameter CorsOrigin | `*` for the first deploy (press Enter). Restrict it after Amplify Hosting is ready. |
| Parameter StageName | `$default` (press Enter) |
| Confirm changes before deploy | `Y` |
| Allow SAM CLI IAM role creation | `Y` (creates the least-privilege roles) |
| Disable rollback | `N` |
| `DonationsFunction` may not have authorization defined, Is this okay? | `Y` |
| `RequestsFunction` may not have authorization defined, Is this okay? | `Y` |
| `DeliveriesFunction` may not have authorization defined, Is this okay? | `Y` |
| `DashboardFunction` may not have authorization defined, Is this okay? | `Y` |
| Save arguments to configuration file | `Y` → `samconfig.toml` (git-ignored) |

The "authorization" question appears because the API has no sign-in yet (demo mode). The guided setup also creates a small S3 bucket for SAM deployment artifacts.

Later deploys use the saved answers:

```powershell
sam deploy
```

### 5. Read the API URL

```powershell
$ApiUrl = aws cloudformation describe-stacks --stack-name blanketrun --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text
$ApiUrl
# Example: https://abc123def4.execute-api.us-east-1.amazonaws.com
```

All outputs:

```powershell
aws cloudformation describe-stacks --stack-name blanketrun --query "Stacks[0].Outputs" --output table
```

### 6. Test the deployed API

```powershell
.\scripts\smoke-test.ps1 -ApiUrl $ApiUrl
```

The script checks the full workflow on real AWS: health, donation, request, approval with stock reservation, delivery, claim, **duplicate claim must return 409 `DELIVERY_ALREADY_CLAIMED`** (the DynamoDB conditional write), skipped status step must return 409, picked up → in transit → delivered, stock and request totals, and dashboard stats. It exits with code 0 on success and prints the created ids.

Quick manual check if needed:

```powershell
Invoke-RestMethod "$ApiUrl/health"
Invoke-RestMethod "$ApiUrl/donations"
```

Optional: seed the six demo donations (flagged `isSample: true`):

```powershell
$env:AWS_REGION = "us-east-1"
$env:TABLE_NAME = "BlanketRun"
npm run seed
```

(The seed script uses your local AWS credentials from `aws configure`.)

### 7. Put the frontend on Amplify Hosting

1. Push this repository to GitHub.
2. In the AWS Amplify console choose **Create new app** → **Host web app** → GitHub → select the repository and branch.
3. Amplify reads `amplify.yml` from the repository root (`cd frontend`, `npm install`, `npm run build`, artifact `frontend/dist`).
4. Add the environment variable `VITE_API_URL` = your `$ApiUrl` value (no trailing slash).
5. Deploy and copy the app URL (for example `https://main.abc123.amplifyapp.com`).
6. Lock down CORS to that URL and redeploy the backend:

```powershell
sam deploy --parameter-overrides "CorsOrigin=https://main.abc123.amplifyapp.com" "TableName=BlanketRun" 'StageName=$default'
```

Use single quotes around `'StageName=$default'` in PowerShell so `$default` is not treated as a variable.

7. Open the Amplify URL: the donor inventory should load from the real DynamoDB table.

If you change `VITE_API_URL` later, Amplify applies it on the next build/redeploy.

### 8. Clean up

Delete the whole backend stack (HTTP API, four Lambda functions, their IAM roles, the DynamoDB table and its data):

```powershell
cd backend
sam delete --stack-name blanketrun
```

Answer `Y` to the prompts. The stack is deleted asynchronously; check the CloudFormation console until it is gone.

Some things are outside the stack and can stay behind:

```powershell
# 1. Lambda log groups (created automatically by Lambda)
aws logs describe-log-groups --log-group-name-prefix "/aws/lambda/blanketrun" --query "logGroups[].logGroupName" --output json |
  ConvertFrom-Json | ForEach-Object { aws logs delete-log-group --log-group-name $_ }

# 2. Amplify Hosting app (get the app id first)
aws amplify list-apps --query "apps[].{id:appId,name:name}" --output table
aws amplify delete-app --app-id <app-id>

# 3. Check for leftover tables or stacks
aws dynamodb list-tables
aws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE --query "StackSummaries[].StackName" --output table
```

The SAM-managed artifact bucket (`aws-sam-cli-managed-default-...`) is shared by your SAM projects. It holds small zip files; you can leave it, or empty and delete it from the S3 console when you no longer use SAM.

---

## Avoid unexpected AWS charges

Typical costs for this stack are very small, but no bill can be guaranteed. Check the AWS Free Tier page and the pricing pages for your region before you deploy. As a guide at the time of writing:

- **AWS Lambda** has an always-free tier of 1 million requests and 400,000 GB-seconds per month.
- **API Gateway HTTP API** has a 12-month free tier for new accounts (1 million requests per month).
- **DynamoDB on-demand** has a free tier (storage plus a small number of read/write units per month); extra requests cost very little per million, but there is no hard cap.
- **Amplify Hosting** has a 12-month free tier (build minutes and data served); extra usage is billed.
- **CloudWatch Logs** charges for log storage beyond the free allowance (tiny for a demo).

What this project does to keep costs low:

- DynamoDB is **on-demand** (`PAY_PER_REQUEST`): no provisioned capacity, no idle charge; point-in-time recovery is off (no backup storage charge).
- **No always-on services**: no EC2, RDS, NAT gateway, VPC endpoints or OpenSearch. Lambda runs only when a request arrives.
- **API Gateway throttling** (10 requests/second, burst 20) limits runaway loops or abuse.
- **Table is deleted on stack delete** (`DeletionPolicy: Delete`) so `sam delete` leaves no data behind.

Do these four things before and after the demo:

1. **Create an AWS Budget** before deploying: Billing and Cost Management → Budgets → Create budget → Monthly cost budget (for example 5 USD) with an email alert. Also turn on **Free Tier usage alerts** in Billing → Billing preferences.
2. **Do not run load tests** and do not seed thousands of rows.
3. **Run `sam delete --stack-name blanketrun`** as soon as judging or the demo is over. Delete the Amplify app too (see Clean up).
4. **Check the Billing console** (Cost Explorer) one or two days after deploying to confirm charges stay near zero.

Never commit AWS access keys. If a key is exposed, deactivate it in IAM immediately.

---

## Demo data

- `backend/src/data/sampleData.mjs` holds six sample donations with fixed ids.
- Local API: seeded on start (MemoryStore only) unless `SEED_DEMO_DATA=false`.
- DynamoDB: `npm run seed --workspace backend` (safe to run more than once; existing ids are skipped). It seeds donations and their activity entries; every record has `isSample: true`.
- The UI shows a **Sample** badge on those donations and marks landing figures as **Sample data**.

---

## API

All endpoints are implemented in the backend:

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/health` | `{ "status": "ok" }` |
| `GET` | `/donations?status=&itemType=` | All donations, newest first, with a global `summary` (available stock counts active listings only) |
| `POST` | `/donations` | Create a donation (201) |
| `PATCH` | `/donations/{id}` | Edit fields or status; send `updatedAt` for optimistic locking (409 `STALE_UPDATE`) |
| `GET` | `/requests?status=` | Requests, newest first; contact fields and allocations are hidden. `status` can be `pending`, `approved`, `rejected`, `partially_fulfilled` or `fulfilled`. |
| `POST` | `/requests` | Create a pending shelter request (201) |
| `PATCH` | `/requests/{id}` | Admin only (needs `x-admin-key`). `{ "status": "approved" }` reserves stock in a transaction (409 `INSUFFICIENT_STOCK` with `shortfall`); `{ "status": "rejected" }` rejects without reserving stock; or edit `priority` / `notes` |
| `GET` | `/deliveries?status=` | Deliveries, newest first; volunteer contact and status history hidden |
| `POST` | `/deliveries` | Admin only (needs `x-admin-key`). `{ "requestId", "items"?, "notes"? }` — omit `items` to ship all ready units, or list quantities for a partial delivery (201) |
| `POST` | `/deliveries/{id}/claim` | `{ "volunteerName", "volunteerContact"? }` — conditional write; second claimer gets 409 `DELIVERY_ALREADY_CLAIMED`. Returns `{ delivery, claimToken }`. |
| `PATCH` | `/deliveries/{id}/status` | `{ "status": "picked_up" \| "in_transit" \| "delivered", "volunteerName", "claimToken" }` — one step at a time; `volunteerName` (case-insensitive) and `claimToken` must match the claimer; `delivered` updates request and donations in a transaction |
| `GET` | `/dashboard/stats` | Totals, per-item breakdown, active volunteers, recent activity, sample-data flag |

Full request and response shapes, error codes and data model: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#5-api-contract).

Quick local checks (local API running):

```powershell
Invoke-RestMethod "http://127.0.0.1:8787/health"
Invoke-RestMethod "http://127.0.0.1:8787/donations"
.\backend\scripts\smoke-test.ps1 -ApiUrl "http://127.0.0.1:8787"
```

---

## Security

- No AWS credentials in frontend code or in git. Only `VITE_API_URL` is public.
- Input is validated on the server: types, enum values, integer ranges, length limits, control characters stripped, whitespace trimmed.
- Request bodies are capped at 64 KB. Errors never return stack traces or internal details.
- DynamoDB expressions use placeholders, never string concatenation of user input.
- Optimistic locking on donation, request and delivery updates; conditional writes for claims; transactions for stock changes.
- Each Lambda function has its own IAM role with only the actions it uses; the dashboard function is read-only.
- Volunteer contact details and shelter contact details are kept out of public responses and error details.
- CORS defaults to `*` for the first deploy. Set `CorsOrigin` to your Amplify URL before sharing the link.
- **Demo-mode auth boundary (not production security):** admin actions (approve, reject, create delivery) need the `x-admin-key` header. The server reads `ADMIN_KEY` from its environment and fails closed (403 `ADMIN_NOT_CONFIGURED`) when it is unset. The key is stored in AWS Systems Manager? No — it is a SAM `AdminKey` parameter (NoEcho) passed to Lambda as `ADMIN_KEY`. On the deployed site the admin types the key into the dashboard; it is kept in session storage only. Local dev uses `local-admin-key`.
- **Volunteer identity:** when a volunteer claims a delivery, the API returns a private claim token once. Later status updates need the claimer's name (case-insensitive) and that token. A wrong name or wrong token gets 403 `NOT_YOUR_DELIVERY`. The token is stored in this browser's local storage; it is not a sign-in and can be lost.
- **Open gap:** no Amazon Cognito sign-in yet. The admin key and claim token are a documented demo boundary, not production authentication. Do not put private data in a public demo.

---

## Known limitations

- **Real AWS behaviour is unverified** until `sam deploy` and `scripts/smoke-test.ps1` are run against the deployed API.
- Shelter, volunteer and admin screens are not built yet; the role picker marks them as coming next.
- No sign-in (open demo mode).
- The seed script seeds donations only for now; requests and deliveries are created through the API.
- Local MemoryStore data is not persisted.
- Landing page impact figures are static sample data, labelled "Sample data".
