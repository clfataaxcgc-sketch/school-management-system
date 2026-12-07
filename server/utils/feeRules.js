// Pure fee rules. Money is handled as INTEGER minor units (cents) everywhere on the server so
// 0.1 + 0.2 style errors can never change a balance; the API converts at the edges.
// These are SCHOOL fees (money students owe their school) and have nothing to do with the
// platform's SaaS subscription payments.

export const MAX_MINOR = 100_000_000_00; // 100 million in major units: a sanity cap

export const toMinor = (value) => {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  const minor = Math.round(n * 100);
  return minor > MAX_MINOR ? null : minor;
};

export const toMajor = (minor) => Math.round(minor) / 100;

// items: [{ name, amountMinor }]. Returns { ok, errors, subtotalMinor }.
export const validateItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, errors: ["Add at least one fee item"], subtotalMinor: 0 };
  const errors = [];
  let subtotalMinor = 0;
  items.forEach((item, i) => {
    if (!item || typeof item.name !== "string" || !item.name.trim()) errors.push(`Item #${i + 1} needs a name`);
    if (!Number.isInteger(item?.amountMinor) || item.amountMinor <= 0) errors.push(`Item #${i + 1} needs an amount greater than 0`);
    else subtotalMinor += item.amountMinor;
  });
  return { ok: errors.length === 0, errors, subtotalMinor };
};

// A discount can be anything from 0 up to the subtotal.
export const invoiceTotals = (subtotalMinor, discountMinor = 0) => {
  if (!Number.isInteger(discountMinor) || discountMinor < 0) return { ok: false, error: "The discount must be 0 or more" };
  if (discountMinor > subtotalMinor) return { ok: false, error: "The discount cannot exceed the invoice subtotal" };
  return { ok: true, subtotalMinor, discountMinor, totalMinor: subtotalMinor - discountMinor };
};

export const balanceMinor = (totalMinor, paidMinor) => Math.max(totalMinor - paidMinor, 0);

// Payment status of an invoice. `overdue` is separate because an invoice can be both partial AND overdue.
export const invoiceState = ({ totalMinor, amountPaidMinor, dueDate, voidedAt }, now = new Date()) => {
  if (voidedAt) return { status: "void", overdue: false, balanceMinor: 0 };
  const balance = balanceMinor(totalMinor, amountPaidMinor);
  let status = "unpaid";
  if (balance === 0) status = "paid";
  else if (amountPaidMinor > 0) status = "partial";
  const overdue = balance > 0 && !!dueDate && new Date(dueDate).getTime() < now.getTime();
  return { status, overdue, balanceMinor: balance };
};

export const PAYMENT_METHODS = ["cash", "bank_transfer", "mobile_money", "cheque", "other"];

export const formatNumber = (prefix, n) => `${prefix}-${String(n).padStart(6, "0")}`;

// Collection summary from plain invoice rows (the same maths the report aggregation uses).
export const summarizeInvoices = (invoices, now = new Date()) => {
  const out = { invoicedMinor: 0, collectedMinor: 0, outstandingMinor: 0, overdueMinor: 0, counts: { unpaid: 0, partial: 0, paid: 0, overdue: 0 } };
  for (const inv of invoices) {
    const s = invoiceState(inv, now);
    if (s.status === "void") continue;
    out.invoicedMinor += inv.totalMinor;
    out.collectedMinor += inv.amountPaidMinor;
    out.outstandingMinor += s.balanceMinor;
    out.counts[s.status] += 1;
    if (s.overdue) { out.overdueMinor += s.balanceMinor; out.counts.overdue += 1; }
  }
  return out;
};
