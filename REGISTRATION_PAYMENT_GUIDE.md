# School registration with mandatory payment

Flow: `POST /api/registrations` (stored as **pending**, nothing is created) -> `POST /api/registrations/:id/pay`
(server asks the payment provider to collect the plan price from the payer's wallet) -> only a
**verified** payment creates the School, the **active** subscription and the School Admin
(temporary password emailed, must be changed at first login) and sends the confirmation email.

* The browser holds a secret token (`x-registration-token`) for its own registration; only a hash is stored.
* Amount and currency always come from the stored plan ($20 / $30 / $50), never from the request.
* A failed / rejected / unconfirmed payment leaves the registration **pending** with all data kept; retry with `/pay`.
* Duplicate protection: one open registration per school email and admin email; one open payment attempt
  per registration; `Idempotency-Key` header; atomic `pending -> succeeded` settlement; unique provider transaction id.
* Verified payments can arrive from the provider's direct answer, the signed webhook (`POST /api/payments/webhook`,
  HMAC-SHA256 in `x-signature`, secret `PAYMENT_WEBHOOK_SECRET`) or the platform owner's manual confirm.
* Activation is resumable: if the server stops after the payment was verified, the status check (or
  `POST /api/platform/registrations/:id/retry-activation`) finishes it without creating anything twice.
* Platform owner: `GET /api/platform/registrations`, existing `/api/platform/payments` (registration payments included).

Setup: see the payment block in `server/.env.example`. Not verified against the live WaafiPay API yet:
run one sandbox payment before going live (see the delivery report).
