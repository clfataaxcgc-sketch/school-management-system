# Security audit

Method: manual review of the actual source (server.js, middleware, controllers, routes, models, upload handling, Docker/nginx files, client auth/storage) plus automated static tests. **No dynamic testing, dependency scan (`npm audit`), or penetration test was possible** (no network, no MongoDB, no Docker in the audit environment). "Fixed" means the code was changed and, where stated, unit-tested; it does not mean verified against a running system.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **High** | **CSRF on cookie sessions.** In production the auth cookie is `SameSite=None`, and the API parses form-encoded bodies (no CORS preflight), so another website could submit a form as a logged-in user. | **Fixed**: `middleware/originGuard.js` refuses state-changing `/api` requests whose `Origin` is not `CLIENT_URL` (no-Origin requests such as curl and the payment webhook pass). Unit-tested; wiring tested statically. |
| 2 | Medium | **Account enumeration via password reset**: when the reset e-mail failed, only existing accounts got a 500. | **Fixed**: failure is logged, response is identical. Integration test written (not executed). |
| 3 | Medium | **Rate limiting behind a proxy** saw the proxy's IP (all users share one bucket). | **Fixed**: `TRUST_PROXY` setting documented. |
| 4 | Medium | **JWT is stateless, valid 7 days; logout only cleared the cookie; the token is also kept in `localStorage`.** (Correction to the first audit: a password change/reset already invalidated older tokens via `passwordChangedAt`.) | **Fixed, partly opt-in**: `User.tokenVersion` is stored in every token; **logout now revokes all of the user's tokens** and closes their sockets; Socket.IO uses the same policy. `AUTH_COOKIE_ONLY=true` removes the token from the JSON response and ignores the bearer header (cookie only, no `localStorage`). **The default is still "both"** so existing logins keep working; switching is a deployment decision (needs HTTPS). Unit-tested (`sessionRules.test.js`); the end-to-end login/logout flow was not executed. |
| 5 | Medium | **MongoDB without authentication** in the default compose file (not published outside Docker, so only reachable from the compose network). | **Mitigated, still open by default**: `docker-compose.auth.yml` enables a password (untested). |
| 6 | Low | nginx had no security headers, caching rules or gzip. | **Fixed** (nosniff, frame, referrer, permissions headers; immutable cache for hashed assets; `index.html` not cached). Not run. |
| 7 | Low | `npm run lint` existed but ESLint was not installed or configured, so the lint step could not work. | **Fixed**: ESLint 9 flat config + dev dependencies added. **Never executed** here. |
| 8 | Low | `react/no-unescaped-entities` violations (apostrophes in JSX text) in 6 existing pages. | **Fixed**. |
| 9 | Low | Upload extension was stored with its original case. | **Fixed** (lower-cased; the allow-list already compared lower-case). |
| 10 | Low | Registration returns different messages for an existing school/admin e-mail (account existence disclosure). It is rate limited. | **Open (accepted trade-off)**: a sign-up form needs to tell the user; alternative is e-mail verification. |
| 11 | Info | **No lockfiles** (`package-lock.json`) and `npm audit` not run: dependency versions float and vulnerabilities are unchecked. | **Open**: run `npm install` + `npm audit` and commit lockfiles. |
| 12 | Info | `xss-clean` is unmaintained; React escapes output by default, `mongo-sanitize` and Mongoose casting cover NoSQL operators. | Open (recommendation: remove or replace with explicit validation). |
| 13 | Info | Gradebook rows are not year-scoped, so closed-year protection does not cover them (exams do). | Documented limitation. |

No Critical findings were confirmed.

## Verified by static/unit tests (executed)
Every query on a tenant model in every controller includes `schoolId` taken from the authenticated user (never from body/query/params); every school route uses `protect`; every feature route is gated by the subscription middleware; no route lets a school admin change a payment; the webhook verifies the HMAC signature before settling; `/uploads` requires login and school match; every model carries `schoolId` except the explicit platform-level ones; CSRF guard logic; seed safety guard; webhook signature verification (timing-safe).

## Implemented by design, not dynamically tested
Password hashing (bcrypt), login/reset rate limiting (`authLimiter`), helmet headers, strict CORS to `CLIENT_URL`, 50 kb body limit, file-type allow-list and size limits on uploads, per-school upload folders, JWT secret strength check in production, no stack traces in production errors, audit log for platform-owner and sensitive school actions, atomic plan limits, atomic payment settlement and idempotent webhooks.

## Tenant isolation checks for the new modules
`tests/modules.integration.test.js` (written, **not executed**) tries cross-school GET/PUT/DELETE on academic years, timetables, lessons, examinations, papers, results and reports with real IDs from another school, and requires 404.

## Required before go-live
Run the integration suites (`TESTING_GUIDE.md`), `npm audit`, build and lint, deploy behind HTTPS, decide on finding 4, and test the Docker checklist in `DEPLOYMENT.md`.

## Round 2 changes (this revision)
| Severity | Change | Verified |
|---|---|---|
| High | **Cross-site WebSocket hijacking**: browsers do not apply CORS to WebSocket upgrades, so with cookie auth another site could open a socket as the user. The Socket.IO handshake now checks `Origin` (`allowRequest`). | origin logic unit-tested; not run against a live socket |
| Medium | **File uploads**: content is now checked against magic bytes (a renamed `.exe` as `.pdf/.png/.txt/.zip/.docx` is refused, file deleted); filenames are 128-bit random; non-image/PDF files are served as downloads with `nosniff`; **per-school storage quota** from the plan (`maxStorageMB`: Basic 500, Professional 5120, Enterprise 51200 MB: *my proposed defaults, change them in Platform -> Plans*), measured from disk and serialized per school within one process. | unit-tested with real files (12 tests) |
| Medium | **Malware scanning**: an optional ClamAV (clamd INSTREAM) client; `UPLOAD_SCAN_REQUIRED=true` fails closed. **Disabled unless `CLAMAV_HOST` is set. No scanner was run, so no protection is claimed**: only the protocol framing was tested against a fake clamd. | protocol only |
| Medium | Bug in my own new code found by its test: the upload lock left an unhandled promise rejection that could crash Node. Fixed. | regression test passes |
| Low | Health endpoint is now **readiness** (503 until MongoDB is connected); graceful shutdown on SIGTERM/SIGINT. | not run |
| Info | Fee module money is integer cents; invoice/payment changes are atomic and audit-logged. | rules unit-tested; HTTP not run |

## Still open
Multi-instance deployments: Socket.IO adapter and rate-limit store are in-memory, and the upload quota lock is per process, so **run a single API instance** until you add Redis (not implemented, not verified). `npm audit` and lockfiles (no network). The registration disclosure (#10). Dynamic security testing.
