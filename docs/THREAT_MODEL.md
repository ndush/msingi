# Threat model

Scope: v1 (Stage A, one contractor; designed for Stage B multi-tenant). Method: assets → threats → controls → status. "Phase N" marks controls that land with that phase.

## Assets

Wage money (M-Pesa payouts), material stock, worker personal data (national ID, phone, photos, rates), the truth of site records (logs, progress, incidents) and tenant separation.

## Threats and controls

### 1. Ghost workers (paying people who do not exist or were not on site)
| Control | Status |
|---|---|
| National ID unique per organisation (`worker_private` unique index) | Phase 0 |
| Worker cannot be present at two sites the same day (DB trigger) | Phase 0 |
| Worker without induction at that site cannot be marked present | Phase 1 (service check) |
| Wage sheet built only from **approved** attendance; author of a log cannot approve it | Phase 0 (DB check + policy) |
| Weekly attendance SMS to the worker's own phone ("6 days, KES 3,600 due Friday") | Phase 2 |
| M-Pesa number must be in the worker's own name (registered-name check on B2C result) | Phase 2 |
| Photo + GPS stamps on attendance photos; anomaly report on identical headcounts | Phase 1 / 5 |

### 2. Wage fraud (inflated days, rates or double payment)
| Control | Status |
|---|---|
| Rates readable by finance roles only, writable by owner/QS only, never updated (new row per change) — enforced by RLS | Phase 0 |
| Generator/editor of a wage sheet cannot approve; PM limited by `pmWageApprovalLimitKes`, owner above | Phase 0 (policy) / Phase 2 (flow) |
| Unique request ID per payout; idempotent callback handler; raw callbacks stored; duplicate receipts rejected | Phase 2 |
| Nightly reconciliation against M-Pesa statement; alerts on mismatch | Phase 2 |
| Approved wage lines append-only; adjustments in next period with reason | Phase 2 |

### 3. Stock theft and waste
| Control | Status |
|---|---|
| Balance = sum of `stock_movements`; never typed | Phase 2 |
| Storekeeper cannot approve own write-off | Phase 0 (policy) |
| Issue needs receiver PIN/signature; usage variance vs norm + waste flagged | Phase 2 |
| Large issue without matching progress flagged | Phase 2 |
| Delivery vs PO vs delivery-note mismatch flagged; delivery note photo required | Phase 2 |

### 4. Lost or stolen phones
| Control | Status |
|---|---|
| Refresh token in OS keystore (SecureStore, this-device-only); access token in memory | Phase 0 |
| PIN lockout after 5 attempts; PINs hashed with scrypt + server pepper | Phase 0 |
| Remote sign-out (`POST /users/:id/sign-out`, deactivation) checked on every request | Phase 0 |
| Local SQLite encrypted (SQLCipher key in SecureStore); app PIN on resume | Phase 1 |
| `allowBackup: false` so local data is not copied to cloud backups | Phase 0 |

### 5. Tenant leakage
| Control | Status |
|---|---|
| RLS on every tenant table; API role is not owner and has no BYPASSRLS | Phase 0 |
| Tenant context is transaction-local; nothing visible without it | Phase 0 |
| Tests: A cannot read/insert/update/move B's rows; every `organisation_id` table has RLS | Phase 0 |
| Only one pre-tenant lookup (`auth_resolve_login`) returning ids only | Phase 0 |
| Object storage keys prefixed by organisation; signed URLs short-lived | Phase 1 |

### 6. Account takeover (office)
| Control | Status |
|---|---|
| Password + TOTP mandatory for office roles; TOTP secret AES-256-GCM encrypted at rest | Phase 0 |
| Rotating refresh tokens with reuse detection (revokes family) | Phase 0 |
| httpOnly SameSite=Strict cookie + CSRF header; CORS allowlist; Helmet headers | Phase 0 |
| Per-IP rate limits on login, OTP, MFA; account lockout; uniform error and timing for unknown users | Phase 0 |

### 7. Record tampering and repudiation
| Control | Status |
|---|---|
| Audit trigger on every tracked table (actor, before, after, request id); audit log append-only | Phase 0 |
| Approved logs and their child rows locked in the database | Phase 0 |
| No DELETE privilege for the API role | Phase 0 |

### 8. Malicious uploads
| Control | Status |
|---|---|
| Signed upload URLs scoped to one key, MIME (jpeg/webp) and size (10 MB) checks | Phase 1 |
| Virus-scan hook; photo unusable until `scan_status = clean` | Phase 1 |
| EXIF/GPS read server-side and stored as metadata | Phase 1 |

### 9. Personal data exposure
| Control | Status |
|---|---|
| PII in `worker_private`, readable only by owner/PM/QS/site engineer (RLS) | Phase 0 |
| Request bodies, auth headers and cookies redacted from logs; Sentry `sendDefaultPii: false` | Phase 0 |
| Consent captured at onboarding (`workers.consent_at/by`) | Phase 0 (column) / Phase 1 (UI) |
| Retention setting (`dataRetentionYears`) + purge job for leavers | Phase 5 |

### 10. Secrets
`.env` is git-ignored; config is validated at boot without printing values; gitleaks runs in CI; `pnpm audit` gates high-severity dependencies.

## Control status (end of Phase 5)

| Threat | Controls in place | Verified by |
|---|---|---|
| Ghost workers | National ID unique per org; induction required before attendance; one site per worker per day; wages built only from approved attendance; M-Pesa to the registered number | Walkthrough (attendance, wage generation); DB triggers |
| Wage fraud | Generator/editor cannot approve; PM limit, owner above; unique payout request id; raw callbacks stored; duplicate receipts rejected; nightly reconcile; big week-on-week changes highlighted | Walkthrough (approval limits, mock payouts, duplicate callback); unit tests (Daraja parsing) |
| Stock theft | Balance = sum of movements; issue/transfer under advisory lock; write-off needs a second person; delivery mismatches and duplicate delivery notes/invoices flagged; usage variance against norms | Walkthrough (write-off separation, duplicate delivery note) |
| Lost phones | Refresh token in SecureStore (device-only); SQLCipher DB with keystore key; remote sign-out revokes sessions on the next request; sign-out wipes local data | Remote sign-out test (smoke); engine tests |
| Tenant leakage | RLS on every tenant table, runtime role without BYPASSRLS; policy layer per project | Walkthrough runs with RLS on; Testcontainers isolation suite (needs Docker) |
| Malicious uploads | Signed POST pins key, MIME and size; file-signature sniff on confirm; virus-scan hook (stub); EXIF stored as metadata | Unit tests (signature sniffing) |
| Record tampering | Approved logs, inspections, movements append-only (triggers); amendments are new rows; audit trigger on every table; report exports audited | Walkthrough (approved log locked) |
| Spreadsheet injection | CSV cells starting with `= + - @` are prefixed | Unit test |

## Residual risks

- Two concurrent syncs for the same worker on different sites can race the one-site check (trigger is check-then-insert). Nightly anomaly job re-checks; upgrade path is an advisory lock per worker.
- 15-minute access tokens are re-validated against the session on every request, so revocation is immediate; the cost is one indexed query per request.
- Collusion between an author and an approver is out of scope for technical controls; the audit log and owner dashboards make it visible.
- Virus scanning is a stub until a scanner (e.g. ClamAV sidecar) is wired to `scanForViruses`.
- Mobile sync runs only while the app is open; a phone left closed for days holds unsent logs (the 24-hour banner tells the user).
