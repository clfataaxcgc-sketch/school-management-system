# Installation (local development)

Requirements: Node.js 20+, a MongoDB (local install or `docker run -p 27017:27017 mongo:7`).

```bash
# 1. backend (Express API, port 5000)
cd server
cp .env.example .env          # then set JWT_SECRET (random, 32+ chars) and MONGO_URI
npm install
npm run seed:plans            # the 3 subscription plans (idempotent; also done on server start)
npm run dev

# 2. frontend (React + Vite, port 5173, proxies /api to :5000)
cd ../client
npm install
npm run dev
```
Optional demo data (development only): `cd server && npm run seed` (see SEED_GUIDE.md).
Platform owner account: set `PLATFORM_OWNER_EMAIL` / `PLATFORM_OWNER_PASSWORD` in `.env`, run `npm run create:platform-owner`, then delete the password from `.env`.

The two servers stay separate: the **React app** (Vite in development, nginx in production) and the **Express API**; MongoDB is the third service.
`npm install` could not be run while this work was prepared (no network), so there is no `package-lock.json`: run `npm install` once and commit the lockfiles for reproducible builds.

## Troubleshooting
* `JWT_SECRET must be a random string...` -> only in production mode; set a 32+ character secret.
* Browser shows CORS / "Cross-site request blocked": `CLIENT_URL` in `server/.env` must equal the exact URL of the frontend (scheme + host + port).
* "Your subscription is not active": existing databases need `npm run seed:plans` and `npm run migrate:subscriptions` once (SUBSCRIPTION_GUIDE.md).
* Locked menu items for Examinations: the school's plan does not include `exams` (Professional+).
