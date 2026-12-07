# School fee management guide

Status: IMPLEMENTED (backend + React pages). Money rules are unit-tested (`feeRules.test.js`); HTTP/DB behaviour has integration tests (`fees.integration.test.js`) that were **not executed** in the environment where this was written.

**School fees are not SaaS billing.** Fees are what students owe their school (models `FeeStructure`, `Invoice`, `FeePayment`, `Counter`); the subscription (`SchoolSubscription`, `PaymentTransaction`) is what the school owes the platform. They share no collection and the platform dashboard never counts school fees as revenue. Plan feature key: `fees` (Professional and Enterprise by default, editable in Platform -> Plans; databases seeded earlier: `npm run seed:plans -- --sync-features`). Currency: `School.feeCurrency` (School settings), independent of the USD plan prices.

## Flow
1. Fee structure (items: tuition, books ...; optionally for one class) for an academic year
2. "Create invoices" for a class: one invoice per student, **idempotent** (a unique partial index and a pre-check: a student never gets two live invoices from one structure)
3. Staff record payments (cash, bank transfer, mobile money, cheque, other); each gets a gap-free receipt number `RCT-000001`; invoices `INV-000001` (atomic per-school counters)
4. Discounts (any amount between 0 and the subtotal, never below what was already paid), void a payment (record kept, balance restored) or void an unpaid invoice
5. Reports: invoiced, collected, outstanding, overdue, collection rate, collected per month, by class, largest balances (`/api/fees/reports/summary`)

## Rules enforced on the server
* money is integer cents; an invoice can never be overpaid: the paid amount changes through one atomic update that only matches while `paid + amount <= total`, so parallel payments cannot exceed it
* a student can read only their own invoices and receipts; teachers and parents have **no** fee access (parent access needs a product decision, see the final report)
* new structures/invoices are refused for a closed academic year; outstanding invoices of a closed year can still be paid
* every change to payments, discounts and invoices is written to the school's activity log

## Not implemented
Instalment plans, late fees, refunds to payers (use "void payment"), PDF receipts (the receipt is a printable page), parent payments, online fee collection (no payment gateway for school fees).
