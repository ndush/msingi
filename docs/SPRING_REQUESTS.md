# Requests for the Spring API team

From the MSINGI web and field app team. Updated 16 December 2026.

Both apps now run against the hosted dev server (`http://137.184.142.102:8077`) and were tested end to end on
16 December with all eight test roles. Nine gaps remain; the first four are what users notice most. Five contract
questions are still open.

Shared copy of this list: https://claude.ai/artifact/7c1VQ4cMyvfooMiGzZ5R4F. Integration notes:
[SPRING_API.md](SPRING_API.md).

## Still open

1. **Editing a site.** `/sites/{id}` only has GET. A site saved without a location never gets a weather forecast,
   and a misspelt name can't be corrected.
   Needed: `PATCH /sites/{id}` taking `name`, `lat` and `lng`.
2. **Name of the signed-in user.** `GET /auth/me` returns only `id`, `organisationId`, `role` and `kind`. Only the
   owner and project managers may read `/users`, so every other role sees their phone number in the header instead
   of their name.
   Needed: `name`, `phone` and `email` on `/auth/me`.
3. **Deleting or renaming set-up records.** There is no delete or rename for materials, workers, blocks, units,
   activities, stores, equipment, unit types, suppliers, issues, requisitions or orders. Test entries stay in every
   list.
   Needed: `DELETE` (or an archive flag) and `PATCH name` on those, or a wipe of the dev database that keeps the
   9 test users.
4. **Reports by role.** Checked live: every report answers 403 for the foreman, storekeeper, subcontractor and
   client viewer, and the labour report also for the site engineer and safety officer. The blueprint gives every
   staff role reports, and the client viewer at least the progress report.
   Needed: confirm which roles get which report. The apps follow the server until then.
5. **Portfolio summary needs plan figures.** `GET /dashboard/portfolio` (`ProjectSummary`) has no planned progress,
   end date, budget or missing logs, so the dashboard builds each card from several requests per project and takes
   about 4 seconds.
   Needed on `ProjectSummary`: `plannedPct`, `endDate`, `budgetKes`, `spentKes`, `highIssues` and
   `missingLogsToday`.
6. **Names on list rows.** `LogSummary`, `WriteOffView` and `ActionView` carry ids only, so the apps look names up
   with extra requests per screen.
   Needed: `siteName` and `authorName` on `LogSummary`; `materialName`, `uom`, `storeName`, `requestedByName` and
   `requestedAt` on `WriteOffView`; `ownerName` and `doneAt` on `ActionView`.
7. **Stock in the sync pull.** The phone reads stores and balances for every site after each sync: two requests per
   site, on weak networks.
   Needed: store balances as a pull entity (store id, material id, quantity on hand).
8. **Organisation settings.** `UpdateOrg` takes only a name.
   Needed on `OrgView` and `UpdateOrg`: the owner-approval limit for purchase orders, the hour daily logs are due,
   and the alert thresholds.
9. **Spec and server disagree.**
   - `POST /incidents/{id}/triage` answers 400 "Failed to read request" unless `statutoryNoticeRequired` is sent,
     though `Triage` marks it optional. Please make it optional, or mark it required in the spec.
   - `POST /ai/log-suggestion` answers 404 `AI_NOT_CONFIGURED` on the dev server. Please switch it on there, or
     tell us it stays off.

## Blueprint features Spring does not have

These were taken out of the apps when NestJS was removed. Tell us when any exists and we will add the screen back:

- Snags (defects closed by a second person) and the unit handover pack
- Toolbox talks, lost-time-day safety figures, and the incident investigation form
- Schedule import and worker import (CSV)
- S-curve and progress trend over time (planned against actual by week)
- "Sign out everywhere" (revoke all of a user's refresh tokens)

## Contract questions

The spec leaves these open. The apps use the guess shown; please confirm or correct.

1. **Payout resolve outcome.** `ResolvePayout.outcome` lists no values. The office app sends `PAID` (with
   `mpesaReceipt`) or `FAILED` (with `reason`).
2. **Notification payload.** `NotificationView.payload` is a string. The app reads it as JSON with `title`,
   `message` and an in-app `link` (for example `/logs/{id}`), and shows plain text otherwise.
3. **Two-step at login.** Which error `code` does login return when an enrolled user leaves out `totp`, and how does
   it tell an office user they must enrol first? The web app asks for the code on `mfa_required` and treats
   `mfa_invalid` as a wrong code.
4. **Status values.** Please list the requisition, purchase order, delivery, payout and issue statuses, as
   `UpdateProject.status` now does.
5. **Photo register retry.** If the phone repeats `POST /sites/{id}/photos` with the same `id` after a dropped
   connection, does Spring answer 409 or return the existing photo? The phone treats 409 as "already registered".

## Verified to work

Tested live on 16 December; please keep these as they are: sign-in for all roles; projects, sites, blocks and units
from a unit type; users and project members; worker register, inductions and pay rates; sync push and pull,
including photos uploaded before a log is submitted; daily logs from draft to approved; incidents from the phone,
triage, actions and close; activities and verify; materials, stores, stock receipts, requisitions, purchase orders,
deliveries, write-offs and stock returns; equipment; budget lines and costs; documents; all six report types
(`daily`, `weekly`, `labour`, `materials`, `incidents`, `issues`) as CSV; forecasts with refresh; wage periods from
generate to paid (cash, and M-Pesa up to the stub); and separation of duties with a recorded owner override.

The full run is repeatable: `PW=… node scripts/spring-e2e.mjs Test`.
