# Office web app: page-by-page polish (ultra-spec)

One unit at a time: change, verify, review, then the next. Behaviour is frozen (routes, API calls, permissions, copy meaning).

| # | Unit | Status |
|---|------|--------|
| 1 | Portfolio dashboard (`/`), plus app error boundary and Retry on `ErrorNote` | Approved |
| 2 | Logs list and approval queue (`/logs`, `/logs/:id`) | Awaiting review |
| 3 | Projects and project tree (`/projects`, `/projects/:id`) | Queued |
| 4 | Labour: workers and wage sheets (`/labour`) | Queued |
| 5 | Materials and stores (`/materials`) | Queued |
| 6 | Planning: Gantt and import (`/planning`) | Queued |
| 7 | Safety (`/safety`) | Queued |
| 8 | Issues and risks (`/issues`) | Queued |
| 9 | Quality: snags, inspections, handover (`/quality`) | Queued |
| 10 | Weather (`/weather`) | Queued |
| 11 | Costs (`/costs`) | Queued |
| 12 | Documents (`/documents`) | Queued |
| 13 | Reports (`/reports`) | Queued |
| 14 | Settings (`/settings`) | Queued |
| 15 | Sign-in, MFA enrolment, 404 | Queued |

Visual check: no browser automation is installed here, so each unit is verified by typecheck, lint, tests and build only until Playwright is set up.
