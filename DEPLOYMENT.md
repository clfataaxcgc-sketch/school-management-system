# Deployment (Docker Compose, two-server architecture)

Services: `client` (nginx serving the built React app, port 8080) - `server` (Express API + Socket.IO, port 5000) - `mongo` (MongoDB 7, **no published port**, data in the `mongo-data` volume). Uploaded files live in the `uploads-data` volume. The frontend and the API are **separate servers**; nothing in this project serves React from Express.

> STATUS: the Docker files were reviewed and changed (health checks, nginx headers, optional Mongo auth) but **could not be built or started in the environment where this work was done** (no Docker, no network). Follow "Verification checklist" on your host and report problems.

## 1. Configure
```bash
cp server/.env.example server/.env
# set at least: JWT_SECRET (openssl rand -hex 32), EMAIL_* (password reset mails)
export CLIENT_URL=https://school.example.com      # exact browser URL of the frontend
export VITE_API_URL=https://api.example.com/api   # URL the BROWSER uses to reach the API (baked in at build time)
```
Never commit `server/.env`. Behind a reverse proxy / load balancer also set `TRUST_PROXY=1` in `server/.env`.

## 2. Start
```bash
docker compose up --build -d
docker compose ps            # all three should become "healthy"
docker compose logs -f server
```
Optional MongoDB password: `docker compose -f docker-compose.yml -f docker-compose.auth.yml up --build -d` (read the notes inside that file; the user is only created on an empty volume).

## 3. First-time data
```bash
docker compose exec server npm run create:platform-owner   # needs PLATFORM_OWNER_* in server/.env
docker compose exec server npm run seed:plans -- --sync-features
```
Demo data inside the container (never in production): `docker compose run --rm -e NODE_ENV=development server npm run seed`.

## 3b. HTTPS and cookies
In production the login cookie is `Secure; SameSite=None`, which browsers only accept over HTTPS. Put TLS in front (Caddy, Traefik, nginx, a cloud load balancer). Over plain HTTP (local testing) the app still works through the bearer token the frontend also sends.

## 4. Backup / restore
```bash
docker compose exec mongo mongodump --archive --db school-management > backup.archive
docker compose exec -T mongo mongorestore --archive < backup.archive
docker run --rm -v school_uploads-data:/d -v $PWD:/b alpine tar czf /b/uploads.tgz -C /d .
```
(volume names are prefixed with your compose project name; check `docker volume ls`.)

## Verification checklist (run on your host; nothing below was verified here)
1. `docker compose up --build -d` -> `docker compose ps` shows `healthy` for mongo, server, client.
2. `curl http://localhost:5000/api/health` -> `{"success":true,...}`; open `http://localhost:8080`.
3. Register a school in the UI, log in, create a student (frontend -> API -> MongoDB).
4. Open two browsers as users of the same school: a message arrives instantly (WebSocket works through your proxy; the proxy must allow upgrades on `/socket.io`).
5. Upload an assignment attachment, `docker compose restart server`, download it again; then `docker compose down && docker compose up -d` and confirm the school and its data are still there (volumes).
6. `docker compose kill server` -> it restarts by itself (`restart: unless-stopped`).
7. `nc -zv <host> 27017` from another machine must FAIL (MongoDB is not published).


## Sessions, uploads, scaling (added in the latest revision; none of it verified on a live deployment)
* **Cookie-only sessions**: set `AUTH_COOKIE_ONLY=true` in `server/.env` once the site is on HTTPS (the cookie is `Secure; SameSite=None`). The token is then never visible to JavaScript. Logout revokes all of a user's tokens either way.
* **Malware scanning is OFF by default.** To enable: run a ClamAV daemon (for example the `clamav/clamav` image as an extra compose service), set `CLAMAV_HOST`, `CLAMAV_PORT`, and `UPLOAD_SCAN_REQUIRED=true` to refuse uploads when it is down. Until you do this and test with an EICAR file, do not tell customers uploads are scanned.
* **Storage quota** per school comes from the plan (`maxStorageMB`), measured from the `uploads` volume.
* **Single API instance only.** Socket.IO rooms, rate-limit counters and the upload-quota lock live in the process's memory. Running several API containers needs a Redis-backed Socket.IO adapter and rate-limit store (not implemented). Do not scale `server` beyond 1 replica.
* `/api/health` is readiness (503 until MongoDB is connected), `/api/health/live` is liveness; the API shuts down gracefully on SIGTERM.
* Logs: the API writes to stdout (`docker compose logs`); ship them with your platform's log driver. No monitoring stack is bundled.

## Payment providers
No provider is integrated (see SUBSCRIPTION_GUIDE.md): subscriptions are activated by a verified signed webhook or by the platform owner confirming a payment. Which provider is suitable depends on the country you sell in (card gateways such as Stripe where available, or local mobile-money / bank gateways elsewhere). Tell me the country and I will write the adapter once you have an account and test credentials. Until then keep `PAYMENT_PROVIDER=manual`: schools see "payment pending" and nothing is activated automatically.
School fee payments are recorded by staff and never go through a gateway.
