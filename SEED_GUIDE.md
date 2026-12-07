# Seed guide

| Command (run inside `server/`) | What it does | Production? |
|---|---|---|
| `npm run seed:plans` | inserts the Basic/Professional/Enterprise plans if missing (`-- --sync-features` adds newer feature keys to existing plans) | **yes**, idempotent, never overwrites edited plans |
| `npm run seed:schools` | 4 demo schools + admins + subscriptions + payments | no |
| `npm run seed:demo` | everything demo: academic years, subjects, teachers, classes, students, parents, attendance, assignments, grades, notifications, timetable, examinations + results, platform owner | no |
| `npm run seed` | `seed:demo` (which also ensures the plans) | no |
| `npm run seed:clear -- --confirm` | deletes ONLY schools flagged `isDemo` and their data (+ the demo platform owner) | no |

Previously `npm run seed` pointed to a file that did not exist (`utils/seedData.js`); that is repaired.

## Safety
* demo/clear **refuse** when `NODE_ENV=production`, when `MONGO_URI` is missing, or when the database host is not local (`localhost`, `127.0.0.1`, `mongo`, ...) unless `--allow-remote` is passed. (Unit-tested in `tests/seedGuard.test.js`.)
* nothing is ever dropped: `seed:clear` deletes by the `isDemo` flag only; a real school can never match.
* idempotent: every record is looked up by a natural key first (email, studentId, class name, unique indexes). Run it twice: the second run reports "already existed" and creates nothing. Data is deterministic (seeded PRNG).
* every record carries its own school's id; a non-demo school that happens to use a demo email makes the seed stop.

## What is generated
4 schools: Primary (Basic), High (Professional), College (Enterprise), Lapsed (Basic, expired). Each: last year (closed) + current year (active, 3 terms); subjects, teachers, classes, students (8 per class), parents (one per two students), attendance for the last 10 school days, assignments, grades, notifications, a published Mon-Fri timetable (no conflicts by construction), and (Professional/Enterprise only, because `exams` is a Professional feature) a Midterm per class with papers and results (class 1 published). Subscriptions: active/expired with monthly payments, so the platform dashboard shows MRR, revenue and registrations by month.
School fees (Professional/Enterprise schools): a fee structure per class, an invoice per student, ~2/3 with payments, some discounts. These are SCHOOL fees, separate from the subscription payments.

## Demo logins (LOCAL TESTING ONLY)
Password for every demo user: `Demo#12345` (override with `DEMO_PASSWORD`).
`owner@platform.demo.test` (platform owner); per school `<key>` in `primary | high | college | lapsed`:
`admin@<key>.demo.test`, `teacher1@<key>.demo.test`, `student1@<key>.demo.test`, `parent1@<key>.demo.test`.

STATUS: the seed code passes syntax/import checks and its guard is unit-tested, but **it was not executed against a database here**. Run `npm run seed` twice on your machine and compare the counts the second time (should be 0 created).
