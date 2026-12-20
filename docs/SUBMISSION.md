# BlanketRun — Submission Package

## One-line pitch

BlanketRun is a serverless winter-relief coordinator: donors list winter essentials, shelters request them, volunteers deliver them, and admins watch real stock move from available to reserved to delivered.

## Short description (150–200 words)

BlanketRun coordinates winter essentials between donors, collection points, shelters and volunteers. Donors list blankets, jackets, sweaters and winter kits with quantity, condition and collection point. Shelters request what they need. An admin approves a request and the backend reserves stock from active donations, oldest first, inside one DynamoDB transaction. If stock is short, nothing is reserved and the API returns a clear shortfall. An admin then creates a delivery from the reservation, and volunteers claim it with a single atomic conditional write, so two volunteers cannot win the same route. The claimer gets a private token that only they can use to move the delivery through picked up, in transit and delivered. Completion moves stock from reserved to delivered in one transaction and updates the request to partially fulfilled or fulfilled. A dashboard shows donations, requests, deliveries, per-item totals, active volunteers and a recent activity feed, with sample data clearly labelled. The frontend is React and Vite on AWS Amplify; the backend is four Node.js 20 Lambda functions behind an API Gateway HTTP API, sharing one router and one DynamoDB table with a global secondary index. Admin actions need an access key that the server checks on every call; volunteer identity uses a private claim token. Amazon Cognito sign-in is the next step.

## Three-minute demo script

Time budget: 3 minutes. Speak in short sentences. Show the screen, do not read slides.

- 0:00–0:20 — Problem and solution. "Winter kits sit in closets while shelters run out. BlanketRun moves them." Open the landing page. Point at the three buttons: Donate Winter Essentials, Request Winter Support, Volunteer to Deliver.
- 0:20–0:45 — Donor. Open /app/donations. Show summary cards, filters and search. Add a donation of 10 new blankets at Maple Street Library. Show the listing appear with 10 available.
- 0:45–1:15 — Shelter request. Open /app/requests. Create a request for 6 blankets at Riverside Warm Shelter, high priority. Show it as pending.
- 1:15–1:45 — Admin. Open /app/admin. Enter the admin access key. Show overview cards. Approve the request. Point at available stock dropping by 6 and reserved rising by 6. Create a delivery. Show it as available.
- 1:45–2:20 — Volunteer. Open /app/deliveries. Claim the delivery as Maya Chen. Try to claim again as Sam Patel and show it is blocked. Move the delivery through picked up, in transit, delivered.
- 2:20–2:45 — Results. Open the admin dashboard again. Show delivered stock up by 6, request fulfilled, delivery completed, activity feed. Open /dashboard stats if needed.
- 2:45–3:00 — Close. "Serverless on AWS: Lambda, API Gateway, DynamoDB. Conditional writes stop double claims. Sample data is labelled. Demo mode only; Cognito is next."

## Submission checklist

- [ ] Backend tests pass: `cd backend && npm test` (144 tests).
- [ ] Frontend typecheck and build pass: `cd frontend && npm run build`.
- [ ] Lambda bundle check passes: `cd backend && npm run bundle:api`.
- [ ] Backend deployed with SAM in `ap-south-1`: stack `blanketrun`, table `BlanketRun`.
- [ ] Admin key set as the `AdminKey` parameter (NoEcho) and stored only in `backend/samconfig.toml` (git-ignored).
- [ ] Frontend deployed to Amplify with `VITE_API_URL` set to the API URL.
- [ ] CORS `CorsOrigin` set to the Amplify URL.
- [ ] Live smoke test passes: `.\backend\scripts\smoke-test.ps1 -ApiUrl <api> -AdminKey <key>`.
- [ ] Six sample donations seeded (optional): `npm run seed --workspace backend`.
- [ ] README updated with live URLs and honest limitations.
- [ ] Architecture diagram included in `docs/ARCHITECTURE.md`.
- [ ] Demo video recorded (3 minutes).
- [ ] AWS keys rotated after any exposure; no keys in git.

## Demo data notes

- Six sample donations are seeded with `isSample: true` and shown with a Sample badge.
- Landing and dashboard impact figures are labelled as sample data.
- Do not enter real personal data in a public demo.
