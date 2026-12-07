# Testing guide

```bash
cd server
npm test                 # all test files (integration suites are SKIPPED without a database)
npm run test:report      # same, but prints tests passed/failed AND skipped suites with reasons
```
Node's own summary hides skipped suites (it prints `skipped 0` and does not count their tests). Use `test:report`.

## MongoDB integration tests
They connect to `TEST_MONGO_URI` and **drop that database** (the runner refuses URIs containing "prod").
```bash
# a) local MongoDB
TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=test-secret npm run test:integration
# b) disposable MongoDB in Docker (in-memory, nothing persisted)
docker compose -f docker-compose.test.yml run --rm tests
```
`test:integration` exits with an error when `TEST_MONGO_URI` is missing, so nothing can be skipped silently.

## Suites
| File | Needs DB | Covers |
|---|---|---|
| `subscriptionRules`, `scheduling`, `feeRules`, `sessionRules`, `uploadSecurity` (real files + fake clamd), `examRules`, `gradeCalculations`, `originGuard`, `seedGuard`, `apiError`, `schoolScope`, `generateCredentials`, `tenantIsolation.static` | no | plan matrix, limits, expiry/grace/suspension, billing periods, webhook signatures, timetable/exam conflicts, marks/grades/ranking, academic-year rules, CSRF guard, seed safety, static audit that every tenant query uses `schoolId` and every school route is gated |
| `auth`, `schoolRegistration`, `isolation`, `tenantIsolation.full` | yes | login, registration, password reset, CRUD, tenant isolation across the existing modules |
| `subscription.integration` | yes | activation, limits (incl. 12 parallel requests), feature gating, expiry, webhook replay/amount/signature, platform-owner actions, isolation |
| `fees.integration` | yes | invoice generation idempotency, overpayment and 10 parallel payments, discounts, voiding, receipts, student/teacher/other-school access, report totals, closed-year rules, plan gating |
| `modules.integration` | yes | academic years, timetable (conflicts, races, scoping), examinations (marks, ranking, publication, controlled edits, history lock), plan gating, password-reset non-enumeration, tenant isolation of all of these |

## Frontend
`cd client && npm run lint && npm run build`. ESLint 9 flat config in `client/eslint.config.js`. There is no frontend unit-test framework in the project.
