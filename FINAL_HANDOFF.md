# Final handoff — School Management SaaS

## What is in this package
This is the user's existing project, updated in place. It preserves the React/Vite frontend, Express + Socket.IO API, MongoDB data layer, multi-school tenancy, Platform Owner tools, school subscriptions, fees, academic years, timetable, exams, reports, parent portal, seed utilities, migrations, tests and Docker Compose configuration.

## Local development
Use two terminals:

Terminal 1:
```bash
cd server
cp .env.example .env
# Set a strong JWT_SECRET and configure MONGO_URI
npm install
npm run dev
```

Terminal 2:
```bash
cd client
cp .env.example .env
npm install
npm run dev
```

The API URL is configured through `client/.env` (`VITE_API_URL`) and the allowed browser origin through `server/.env` (`CLIENT_URL`).

## Tests and verification
```bash
cd server
npm run test:report
```
At handoff: 150 unit/static tests passed. Seven MongoDB integration suites were skipped because no test database was available. To run them against a disposable, non-production database:
```bash
TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=test-secret npm run test:integration
```
The integration runner drops its test database. Never point it at production.

Frontend checks:
```bash
cd client
npm install
npm run lint
npm run build
```

## Docker deployment
Read `DEPLOYMENT.md`. The Compose stack uses separate frontend (nginx), API and MongoDB services. Set real domain URLs, secrets and HTTPS before public deployment. Keep one API replica until Redis-backed Socket.IO, rate-limit and upload-quota coordination are implemented.

## Before real production
This handoff is not a production certification. Complete and record:
1. MongoDB integration tests (all seven suites, zero skipped and zero failed).
2. Frontend lint and production build.
3. `npm audit` and committed npm lockfiles for both apps.
4. Docker build/start and health checks on the target host.
5. HTTPS, cookie-only authentication (`AUTH_COOKIE_ONLY=true`), SMTP and backup/restore rehearsal.
6. Configure a real subscription payment provider; manual payment confirmation is the current default.
7. Decide and configure ClamAV if customer-facing malware scanning is required. Scanning is off by default.
8. Browser QA on phone and desktop, in light and dark themes, including every role and cross-school isolation.

See `FINAL_COMPLETION_REPORT.md`, `SECURITY_AUDIT.md`, `TESTING_GUIDE.md` and `DEPLOYMENT.md` for exact scope and limitations.
