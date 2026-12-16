# Using the Spring API

The Spring API (`docs/api/spring-openapi.json`, served on port 8080) is the only backend for MSINGI. This page says how to point the apps at it, what already works, and where the remaining gaps are listed.

## Point the apps at a server

| App | Setting | Default server |
|---|---|---|
| Office web app | `VITE_API_PROXY` in `apps/web/.env.local` changes the dev proxy target. The hosted dev server is `http://137.184.142.102:8077` (Swagger UI at `/swagger-ui/index.html`). It sends no CORS headers, so browsers must go through a proxy. | `http://localhost:8080` |
| Field app | `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`. | `http://10.0.2.2:8080/api/v1` (the host machine, seen from the Android emulator) |

## What already works with the Spring API

All translation lives in `packages/shared/src/spring.ts`, which has tests. A contract test checks every request body below against the OpenAPI file.

- **Sign-in and sessions.** Phone + PIN and email + password become `{login, secret}`. The Site staff tab sends phones as `+254…`. With Spring, the Office staff box takes an email or a phone and sends it exactly as typed, because Spring matches the stored login exactly (the local seed owner is stored as `254…` with no `+`). Spring checks the password rules itself. Tried against a running Spring server on 14 Dec 2026: sign-in, `/auth/me`, `/projects`, refresh, and refusal of a reused refresh token all worked through the web app's proxy. Refresh tokens rotate, and sign-out sends the refresh token.
- **Errors.** RFC 9457 problem details become the apps' own error codes. Examples: `SEPARATION_OF_DUTIES` means "you can't approve your own log", and `STALE_VERSION` means a conflict. Field errors stay attached to their fields.
- **Field app sync.**
  - Daily logs and incident reports go out as `PushItem`s. A log becomes `DAILY_LOG`: `CREATE`, `UPDATE`, or `SUBMIT` when the foreman submits. Its attendance, progress, materials and equipment are mapped to `LogContent`.
  - Results come back per record. A record the server doesn't answer for stays unsent.
  - Pulls use the numeric `since` cursor. Pulled rows are lower-cased into the phone's tables, and logs are converted back to the shape the log screens edit.
- **Conflicts.** "Keep mine" sends `KEPT_CLIENT` and "Keep the office version" sends `KEPT_SERVER`.
- **Office: daily logs and approval.** The logs list reads `GET /sites/{siteId}/logs` for the site in the picker and filters by status on the page. A log reads `GET /logs/{id}`, then fills in names from `/sites/{id}`, `/users`, `/workers`, `/projects/{id}/activities`, `/materials`, `/sites/{id}/equipment` and `/sites/{id}/incidents`. A lookup the user's role can't read shows a dash instead of failing the page. Approve and Return go to `/logs/{id}/approve` and `/logs/{id}/return`. The log's author doesn't see Approve or Return (`GET /auth/me`); the server refuses them either way. The project and site pickers use `/projects` and `/projects/{id}/sites`. A test checks every call against the spec.

## What the Spring API is missing

Since the 15 December 2026 spec, every screen in both apps has a Spring endpoint. What is still missing, and the
values the apps guess, are listed for the Spring team in [SPRING_REQUESTS.md](SPRING_REQUESTS.md).

## Next steps

1. **Run both apps against the live server** to check what was built to the 15 December spec but not yet run:
   photo upload from the phone, payout settle, two-step sign-in, documents upload, reports, and the guessed values in
   [SPRING_REQUESTS.md](SPRING_REQUESTS.md#contract-questions).

## Browser test against the Spring dev server (14 Dec 2026)

Every screen and tab of the office web app was opened in Chrome, signed in as the Spring seed owner. Nothing was written to the server.

| Works on Spring | Says "needs a part of the Spring server that isn't built yet" |
|---|---|
| Portfolio, Projects list and New project (with first site), Daily logs, Labour › Workers and Wage sheets list, Materials › Stores, Weather (lost days), Safety › Incidents tab loads, Reports, Settings › People | Project page (`/projects/{id}/tree`, `s-curve`, `costs`, `trends`), Planning (`/projects/{id}/schedule`), Materials › Requisitions, Purchase orders, Write-offs list, Safety (`/incidents`, `/safety/stats`, toolbox talks), Issues, Quality (snags, inspections list, handover), Costs, Documents, Settings › Organisation and My notifications |

The project page matters most: without it there is no way to add a second site, blocks or units from the web app on Spring. Most of these screens can be moved over, because Spring has the data under other paths (for example `/projects/{id}/activities` for Planning and `/sites/{id}/incidents` for Safety). Issues, costs, documents, organisation settings and notification settings need new Spring endpoints.

Not yet tested: anything that writes (registering, approving, paying) and the field app's sync against the live server.

### Field app log sync fix (14 Dec 2026)

Found in the browser test: every save of a log after the first was sent as a new record (CREATE) or a bare SUBMIT,
so Spring stored 11 conflicts and the log stayed a draft. Fixed:

- A save is now based on the version pulled from the server when the log is no longer in the outbox (`queue` in `apps/mobile/src/sync/sqlite.ts`). This bug affected the NestJS API too.
- A submitted log goes as two pushes: its content (CREATE / UPDATE), then SUBMIT only if the content was accepted (`springSubmits`), with a stable derived clientId (`submitClientId`). A conflicting edit can no longer submit the server's older copy.
- "Keep mine" on Spring resolves every open conflict for the record and sends the phone's copy again on the server's version; Spring's resolve only records the choice.

### End-to-end test with the user (14 Dec 2026), all on the "TEST smoke" project

Project and site → foreman → worker with induction → daily log on the phone (browser preview) with attendance and a
near-miss → submitted → approved in the office → pay rate → wage period generated (1 day + 1 h OT = KES 1,700) →
approved with owner override → paid in cash. Every step was checked read-only on the Spring server.

Fixed along the way: log saves sent as new records (conflicts), submit idempotency key not a UUID, rate column
hidden until a rate existed, Wages tab on Spring paths, no cash payment on a "paying" sheet.

Still open on Spring: photos (no upload), consent storage, deleting projects / periods, editing period dates,
M-Pesa payouts untested (TEST worker was registered before a blank M-Pesa phone defaulted to the worker phone, so pay fell back to cash).

### More screens on Spring (14 Dec 2026)

| Screen | On Spring | Not available (no endpoint) |
|---|---|---|
| Planning | Activities per project, planned % and delay flags from the shared maths, Verify | CSV import, phase / block / unit names, likely causes |
| Safety | Incidents for the chosen site or all project sites, triage (severity + root cause), add action, mark done, close; figures counted from the incident list | Separate investigation step, listing an incident's actions, overdue actions, toolbox talks |
| Quality | Inspections, gathered per activity of the chosen project | Snags, handover pack |
| Materials › Write-offs | — | Spring can create and decide write-offs but has no list to show them |

### M-Pesa test (14 Dec 2026, TEST site 2)

Worker registered with a blank M-Pesa phone → paid to their own phone. Phone log (half day) → approved → sheet KES 500
→ approved with owner override → Pay by M-Pesa: 1 queued, line `MPESA` / `PENDING`. With no M-Pesa keys the stand-in
never completes it. Fixed: "Record cash payment" was offered for that in-flight line (risk of paying twice).

Gap: a line does not carry its payout id, so the office app cannot offer `POST /wage-payouts/{id}/resolve` or
`/cancel`. Ask the Spring team to add `payoutId` (and the M-Pesa receipt) to `LineView`.
