# UI Revamp Plan: MSINGI office web app

Branch `ui-revamp`. Scope: `apps/web` and `packages/ui` (the Expo field app is untouched).

## Design direction

- **Concept:** the Ndai / Alver instrument console, re-signed for construction: a calm site-office board where the only colour is the thing that needs a decision.
- **Colour jobs:** orange = action and focus only; status = dot + label (ok / warn / danger / info / idle); neutrals do everything else. Light and dark are both first-class, and dark follows the device until the user picks.
- **Type:** Barlow Semi Condensed (titles and figures, brand), Inter (body), JetBrains Mono (labels, money, dates).
- **Signature motifs, each backed by data:** the level staff (actual fill, orange datum line at today's planned %), the hazard edge (blocked work), the beam loader, and hatched "committed" money bars.
- **Not doing:** orb glows, paper grain, the animated crane behind every page (kept on sign-in only), hover lift on static cards, filled pills, fake "live" dots.

## Foundations (done)

| File                                                             | Change                                                                                                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/ui/theme.css`                                          | console role tokens (both themes), mono and label utilities, radius and shadow remap; legacy `status-*` now theme-aware                          |
| `packages/ui/src/tokens.ts` + test                               | `consoleTheme` mirror; contrast test for every text role (caught a failing dark hover, fixed)                                                    |
| `packages/ui` Button, StatusBadge                                | console variants, spinner on loading, dot + label badge                                                                                          |
| `apps/web/src/lib/ui.tsx`                                        | PageHeader eyebrow, Card, Stat, new Kpi/KpiStrip, table-shaped Skeleton, Empty, ErrorNote, Table (mono heads, sort arrows), inputs, Dialog, Tabs |
| `apps/web/src/styles.css`                                        | decoration removed; level-ticks and hatch utilities                                                                                              |
| shell: AppShell, nav, UserBadge, SearchPalette, NotificationBell | grouped rail, breadcrumb, search field, focus moves to the page on route change                                                                  |
| `main.tsx`                                                       | mono font; theme follows the device until the user chooses                                                                                       |

## Page rollout

| #   | Route                                                             | Status |
| --- | ----------------------------------------------------------------- | ------ |
| 1   | Portfolio `/` (pilot)                                             | ☑      |
| 2   | Daily logs `/logs` (pilot)                                        | ☑      |
| 3   | Log review `/logs/:id`                                            | ☑      |
| 4   | Projects `/projects`, `/projects/:id`                             | ☑      |
| 5   | Planning                                                          | ☑      |
| 6   | Labour (workers, wages)                                           | ☑      |
| 7   | Materials and stores                                              | ☑      |
| 8   | Weather                                                           | ☑      |
| 9   | Safety                                                            | ☑      |
| 10  | Issues and risks                                                  | ☑      |
| 11  | Quality                                                           | ☑      |
| 12  | Costs (recharts replaced by shared MoneyBars; dependency removed) | ☑      |
| 13  | Documents                                                         | ☑      |
| 14  | Reports                                                           | ☑      |
| 15  | Settings                                                          | ☑      |
| 16  | Sign-in, MFA, 404, error boundary                                 | ☑      |

## Constraints

Routes, API calls, permissions and copy meaning are unchanged. New dependency: `@fontsource-variable/jetbrains-mono` (the mono register). Small UI-only changes: the log status filter is a segmented control instead of a select (same URL param); the whole project tile is clickable.

## Verification

`pnpm typecheck`, `pnpm lint`, `pnpm test`: all pass. Visual: pilot pages at 1440 and 390 px, both themes, plus loading, error and empty states.

## Rollout notes

- Shared craft: panel work light on every Card, Kpi tiles with odometer figures, icon tiles and optional 20-cell meter, ProgressRing, MoneyBars (lib/money.tsx).
- Legacy status-* and charcoal/orange classes mapped to theme roles on every page (sign-in keeps its always-dark brand scene).
- Bug fixed: programme dial and progress ring drew NaN coordinates when a project had no planned figure.
- Not visually checked: log review detail (/logs/:id) and MFA enrolment; both only use upgraded primitives.
