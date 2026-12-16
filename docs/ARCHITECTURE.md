# MSINGI architecture

> The API is the Spring Boot server (`docs/api/spring-openapi.json`, `docs/SPRING_API.md`); this repo holds only the web and field apps and the shared package. The NestJS API was removed on 2026-12-14 (D40). Sections 3, 7 and 9–11 describe how that API enforced the rules; they stay as the checklist of behaviour the Spring server must match.

## 1. Context (C4 level 1)

```mermaid
flowchart LR
  foreman([Foreman / site engineer / storekeeper<br/>Android phone, often offline])
  office([Owner, PM, QS, safety officer<br/>browser])
  client([Client / funder<br/>read-only portal])
  worker([Worker<br/>no login, SMS only])
  msingi[[MSINGI]]
  mpesa[(Safaricom Daraja<br/>M-Pesa B2C)]
  sms[(SMS provider<br/>Africa's Talking)]
  wx[(Weather API)]
  s3[(Object storage)]
  foreman --> msingi
  office --> msingi
  client --> msingi
  msingi -- attendance + wage SMS --> sms --> worker
  msingi -- wage payouts --> mpesa
  mpesa -- callbacks --> msingi
  msingi --> wx
  msingi --> s3
```

## 2. Containers (C4 level 2)

```mermaid
flowchart TB
  subgraph Phone
    app[Field app<br/>Expo / React Native]
    sqlite[(Encrypted SQLite<br/>local source of truth)]
    keystore[(SecureStore<br/>refresh token)]
    app --- sqlite
    app --- keystore
  end
  web[Office web app<br/>React + Vite]
  api[API<br/>Spring Boot /api/v1]
  worker[Job worker<br/>BullMQ]
  pg[(PostgreSQL 16<br/>RLS per organisation)]
  redis[(Redis)]
  s3[(S3 / MinIO)]
  app -- sync pull/push, HTTPS --> api
  app -- signed upload URL --> s3
  web -- HTTPS, httpOnly refresh cookie --> api
  api -- as msingi_app, tenant context per transaction --> pg
  api --> redis
  worker --> redis
  worker --> pg
  api -- signed URLs --> s3
```

`packages/shared` (schemas, permission policy, calculations, i18n) is imported by the API, web and mobile so validation, permissions and numbers are identical everywhere. `packages/ui` holds design tokens consumed by both web (Tailwind theme) and mobile (StyleSheet).

## 3. API layering

```
controller  HTTP only: parse with a shared Zod schema, call a service, return
service     business rules, can() checks with resource context, transactions
repository  SQL only, parameterised, takes the transaction client
```

Every request runs inside `Db.withTenant(ctx, fn)`: one transaction that first sets `app.org_id`, `app.user_id`, `app.role`, `app.request_id` with `set_config(..., true)`. The settings are transaction-local, so a pooled connection never carries one tenant's context into the next request. The API's database role is not the table owner and has no `BYPASSRLS`, so a query that forgets a `WHERE organisation_id` still cannot see another tenant.

Authorisation is deny-by-default:

1. `AuthGuard` (global) verifies the access token, then re-reads role, active flag, project assignments and session state from the database. Role changes and remote sign-out take effect on the next request.
2. `@RequirePermission()` checks the role matrix.
3. Services call `can(actor, permission, { projectId, authorId, amountKes, ... })` for the rules that depend on the record: project assignment, author-cannot-approve, PM approval limit, subcontractor ownership, client sees approved only.
4. The database repeats the critical rules as constraints: `approved_by <> author_id`, approved logs locked, one log per site per day, a worker at only one site per day, PII and rates readable only by permitted roles.

Errors have one shape: `{ code, message, fieldErrors?, requestId }`. Clients translate `code` with the shared en/sw dictionaries, so users never see raw codes.

## 4. Authentication

| Who | First login | Every login | Tokens |
|-----|-------------|-------------|--------|
| Field roles | SMS code → set PIN | phone + PIN | access 15 min; refresh 30 days in SecureStore |
| Office roles | password → enrol TOTP (restricted token until done) | email + password + TOTP | access 15 min; refresh in httpOnly SameSite=Strict cookie |

Refresh tokens rotate on every use. Presenting an already-rotated token revokes the whole session family (theft signal). Five wrong PINs/passwords lock the account for 15 minutes; login, OTP and MFA endpoints are also rate-limited per IP.

## 5. Daily log lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft: foreman/engineer starts (offline OK)
  Draft --> Submitted: submit (incident flag needs an incident record)
  Submitted --> Approved: PM approves (not the author)
  Submitted --> Returned: PM returns with comment
  Returned --> Submitted: author fixes and resubmits
  Approved --> Amendment: correction needed (new row, reason, original stays visible)
  Amendment --> Approved: approved again (not the author)
  Approved --> [*]
```

Approved is final in the database: `daily_logs_lock` and `log_child_guard` triggers reject any change to an approved log or its attendance/activity rows (error `MS002`). An amendment is a new `daily_logs` row with `amends_log_id` and `amendment_reason`.

## 6. Offline sync

### State machine (per local record)

```mermaid
stateDiagram-v2
  [*] --> local: created or edited on phone
  local --> queued: saved (instant, no network needed)
  queued --> pushing: connectivity + sync tick
  pushing --> synced: server accepted
  pushing --> rejected: server rejected (validation, permission)
  pushing --> conflict: server has a newer version
  pushing --> queued: network error (retry with backoff)
  conflict --> queued: user picks a version
  rejected --> queued: user fixes
  synced --> local: edited again (if not approved)
```

### Flow

```mermaid
sequenceDiagram
  participant P as Phone (SQLite)
  participant A as API
  participant D as Postgres
  P->>A: POST /sync/push {records[] with client UUIDs, base row_version}, Idempotency-Key
  A->>D: per record, in tenant context
  alt server row is approved
    A-->>P: rejected: record_locked (approved records are never overwritten by sync)
  else base row_version is current
    D-->>A: upsert ok
    A-->>P: accepted {id, row_version}
  else server row changed since base
    A->>D: insert sync_conflicts (both versions)
    A-->>P: conflict {server version}
  end
  P->>A: GET /sync/pull?since=V.X
  A->>D: rows WHERE row_version > V OR row_txid >= X (per entity, scoped to the user's projects/sites)
  A-->>P: changes + stock balances + new token V'.X' (more=true while paging)
```

### Sync pull window (token `V.X`)

`row_version` comes from a sequence, so a transaction that took version 10 can commit after one that took 11. A token holding only "11" would never see 10. The token therefore has two parts:

- `V`: the highest `row_version` delivered.
- `X`: `pg_snapshot_xmin` at the moment the pull read, i.e. the oldest transaction still open.

The next pull asks for `row_version > V OR row_txid >= X`. A row from a transaction that was still open at the last pull has `row_txid >= X`, so it is delivered once it commits. Some rows arrive twice; the phone upserts by id, so that is harmless. Pages hold 2,000 rows per entity; while paging (`more=true`) the old `X` is kept. Stock balances are sent whole on every pull: a balance is a sum, not a row.

Idempotency: records carry client-generated UUIDs (primary keys). Each push batch carries an `Idempotency-Key`; the API stores the response and replays it for the same key and body (`409` if the body differs).

### Phone side (`apps/mobile/src/sync`)

- `engine.ts` is the state machine above with storage and network injected, tested in Vitest (100 % lines, 95 % branches). One run = push due outbox records, upload due photos, pull until `more=false`.
- A batch keeps its idempotency key in `meta` until the server answers. If the answer is lost, the same batch is sent again with the same key, so the server replays its answer instead of reporting a false conflict.
- Every local edit bumps the record's `rev`. A push result is applied only if `rev` did not change during the push; otherwise the record goes straight back to `queued`. An edit made mid-push is never marked as sent.
- Photos: `register → upload (signed POST straight to storage) → confirm`, each step idempotent and resumable. A photo waits until the log, incident or issue it belongs to is on the server.
- Retry with exponential backoff (5 s doubling, capped at 15 min). Sync runs on open, every 5 minutes, on returning to the foreground and on reconnect.
- `sqlite.ts`: SQLCipher-encrypted SQLite, key generated on first run and kept in the OS keystore. Pulled rows never overwrite a record with unsent local edits. Sign-out wipes the database.

## 7. Wage sheet lifecycle (Phase 2)

```mermaid
stateDiagram-v2
  [*] --> Open: period starts
  Open --> Generated: period ends, built from APPROVED attendance only
  Generated --> Submitted: accountant checks (differences vs last week highlighted)
  Submitted --> Generated: corrections
  Submitted --> Approved: PM up to limit, owner above; never the generator/editor
  Approved --> Paid: M-Pesa B2C success callback per line (unique request id per payout)
  Approved --> Failed: payout fails
  Failed --> Paid: retry or pay cash (signed sheet photo)
  Paid --> [*]
```

Approved wage lines are never edited; corrections are adjustment lines in the next period. Every raw M-Pesa callback is stored; duplicate receipts are rejected; a nightly job reconciles.

## 8. Data rules

- Money: integer shillings (`bigint`/`int`, `_kes` suffix).
- Time: `timestamptz` in UTC; each site has a timezone for display and for the 7 pm / 9 am log rules.
- Balances (stock, progress, wage totals, budget spent) are computed from rows, never typed.
- Every tenant table has `organisation_id`, RLS, `row_version`/`row_txid` and an audit trigger. A migration test fails if a new table with `organisation_id` lacks RLS.

## 9. Event bus and side effects

Services emit domain events (`log.submitted`, `log.approved`, `incident.reported`, `issue.escalated`, `stock.low`, `wages.approved`, `handover.ready`, ...) on an in-process `EventBus`. Listeners run after the emitting request's transaction commits (`setImmediate`), so a notification never describes a rolled-back change. Notifications, outbound SMS / WhatsApp (stored in `outbound_messages` with a dedupe key before sending) and audit entries hang off these events; modules do not call each other for side effects.

## 10. Jobs

| Job | When | What |
|---|---|---|
| `delay-flags` | nightly | Recomputes `activity_flags` (on track / at risk / delayed / blocked) from approved logs and the plan |
| `escalate-issues` | nightly | Overdue issues step up an escalation level (PM, then owner) |
| `weather-forecast` | nightly | Open-Meteo 7-day forecast per site with coordinates |
| `mpesa-reconcile` | nightly | Payouts with no final callback are queried and settled |
| `missing-logs` | 09:00 site time | Alerts when yesterday's log is missing |
| `expiry-reminders` | daily | Inductions, certificates and permits close to expiry |
| `whatsapp-summary` | evening | Daily summary to users who opted in |

With `REDIS_URL` set, jobs run on BullMQ schedulers. Without it (local dev) they run only via `POST /api/v1/jobs/:name/run` (owner only). Jobs iterate organisations through the `job_organisations()` function and then work inside each tenant's RLS context.

## 11. M-Pesa payouts

```mermaid
sequenceDiagram
  participant Q as QS / PM
  participant A as API
  participant D as Postgres
  participant M as Daraja B2C
  Q->>A: POST /wage-periods/:id/pay
  A->>D: per line: insert payout (unique originator id), COMMIT first
  A->>M: B2C request (originator id)
  M-->>A: POST /webhooks/mpesa/:secret/result
  A->>A: source IP allowlist + path secret
  A->>D: mpesa_store_callback (raw body, always)
  A->>D: apply once: line paid + receipt (unique) or failed
  Note over A,D: duplicate callback → no change; duplicate receipt → rejected
```

`MPESA_MODE=mock` delivers the callback in-process (phones ending in 9 fail) so the full flow runs without Safaricom.
