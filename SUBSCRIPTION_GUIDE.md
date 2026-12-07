# Subscription guide: plans, limits, lifecycle and payments

## Plans (MongoDB-driven)
Defaults live in `server/config/plans.js` (Basic $20, Professional $30 *recommended*, Enterprise $50, monthly, USD).
They are copied into the `subscriptionplans` collection by `npm run seed:plans` (also on server start unless
`SEED_PLANS_ON_BOOT=false`). The seed only inserts missing plans, so it is idempotent and never overwrites edits.
After that the **database is the authority**: the platform owner edits price, limits, features and
active/recommended flags in *Platform → Plans*; every server check reads the stored plan.

## Upgrading an existing deployment
```
cd server
npm run seed:plans -- --sync-features
npm run migrate:subscriptions            # trial of "professional" for schools that have no subscription yet
# or: node utils/migrateSubscriptions.js --plan=basic --days=30
```
Without a subscription a school is blocked by the subscription middleware.

## Enforcement (server side)
`server/middleware/subscription.js`
* `requireFeature(key)` - live subscription AND plan includes the feature (403 `FEATURE_NOT_AVAILABLE`, 402 `SUBSCRIPTION_INACTIVE`)
* `requireActiveSubscription` - live subscription only
* `checkPlanLimit("students" | "teachers")` - **atomic** reservation (`UsageCounter`, one `findOneAndUpdate` that only
  increments while `counter < limit`), so parallel requests cannot exceed the limit. A 4xx response releases the slot;
  deleting a student/teacher releases it. 403 `PLAN_LIMIT_REACHED`.
* Expiry is evaluated on every request from `endDate` (no cron needed) and recorded once in `SubscriptionHistory`.

Routes gated: students, teachers, classes, subjects, attendance, assignments (+uploads), grades, messages, notifications,
admin dashboard, parents (active subscription only), reports (`basic_reports`, `advanced_reports`, `data_export`),
school logo (`custom_branding`). The React app hides/locks the same things, but only for convenience.

`UsageCounter` can drift only upward after a crash; the platform owner can re-sync it with
`POST /api/platform/schools/:id/usage/reconcile` (run while the school is idle).

## Payments
No payment provider is bundled and **none is claimed to work**.
* A school starts a payment with `POST /api/subscription/checkout`. The amount is copied from the stored plan; the client
  sends only a plan slug. One open attempt per school/plan/purpose (duplicates return the same attempt).
* Status stays **pending** until verified by either
  1. the platform owner (*Platform → Payments → Confirm*, audit-logged), or
  2. `POST /api/payments/webhook` with header `x-signature: sha256=<hex HMAC-SHA256 of the raw body, key PAYMENT_WEBHOOK_SECRET>`
     and JSON `{ "reference", "status": "succeeded"|"failed", "amount", "currency", "providerTransactionId?", "paymentMethod?" }`.
     Amount/currency must equal what was stored; the pending -> succeeded transition is one atomic update, so replays and parallel
     deliveries activate/extend a subscription **once**.
* To connect a real provider (Stripe, WaafiPay, ...) write an adapter that creates the checkout at the provider and maps the
  provider's own webhook/signature format to the payload above (or replace `handleWebhook`). Needs provider credentials: not done here.
* Card data is never stored. School admins have no endpoint that can change a payment or subscription state.

## Plan changes
* Upgrade / first payment: pays now, new plan starts now.  * Renewal: extends from the current end date.
* Downgrade: scheduled for the next renewal; refused if current usage exceeds the smaller plan.  * Cancel: access until the paid period ends.
* Platform owner: `POST /api/platform/schools/:id/subscription` (manual or complimentary), every action in `AuditLog`.

## Tests
`npm test` runs the pure-logic tests (plan matrix, limits, expiry, billing periods, webhook signatures) and the static
tenant/subscription audit. `tests/subscription.integration.test.js` (limits, races, gating, webhook replay, isolation, platform owner)
needs MongoDB: `TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-test JWT_SECRET=x PORT=5098 npm test`.

## Lifecycle states (all implemented, see `utils/subscriptionRules.js` and its unit tests)
| Status | Access | How it happens |
|---|---|---|
| `trialing` | yes until `endDate` | registration (plan/length: `TRIAL_PLAN_SLUG`, `SUBSCRIPTION_TRIAL_DAYS`) |
| `active` | yes until `endDate` (+ `SUBSCRIPTION_GRACE_DAYS`, default 0) | a VERIFIED payment or a manual activation |
| `cancelled` | yes until `endDate` | school admin cancels |
| `expired` | no | `endDate` passed (evaluated on every request, recorded once in history) |
| `suspended` | no, regardless of dates | platform owner: `POST /api/platform/schools/:id/subscription/suspend` (and `/resume`) |
| `pending_payment` / `past_due` | no | no trial configured / reserved for providers |

Grace period applies only to a PAID (`active`) subscription; trials and cancelled subscriptions get none.

## New feature keys (examinations, timetable, academic years)
`academic_years` and `timetable` are in every plan; `exams` is Professional and Enterprise.
For a database that was seeded BEFORE these existed run `npm run seed:plans -- --sync-features` (additive: it adds the
new keys to the default plans and never removes a feature you configured), or edit the plans in *Platform -> Plans*.

## Not implemented (spec examples that do not exist in this codebase)
Per-plan limits for classes and storage are not enforced (only students and teachers are limited). Adding another limit
means: a field in `SubscriptionPlan.limits`, an entry in `LIMITED_RESOURCES`, a counter in `UsageCounter`, and `checkPlanLimit("classes")` on the route.
