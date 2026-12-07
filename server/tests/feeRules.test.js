import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { toMinor, toMajor, validateItems, invoiceTotals, invoiceState, balanceMinor, formatNumber, summarizeInvoices } from "../utils/feeRules.js";

describe("money", () => {
  test("decimal input becomes exact integer cents", () => {
    assert.equal(toMinor(0.1 + 0.2), 30);
    assert.equal(toMinor("19.99"), 1999);
    assert.equal(toMinor(100), 10000);
    assert.equal(toMajor(1999), 19.99);
  });
  test("negative, NaN, text and absurd amounts are refused", () => {
    for (const bad of [-1, NaN, Infinity, "abc", null, undefined, 1e12]) assert.equal(toMinor(bad), null, String(bad));
  });
});

describe("invoice items and totals", () => {
  test("items must be named and positive", () => {
    assert.equal(validateItems([{ name: "Tuition", amountMinor: 50000 }, { name: "Books", amountMinor: 2500 }]).subtotalMinor, 52500);
    assert.equal(validateItems([]).ok, false);
    assert.equal(validateItems([{ name: "", amountMinor: 100 }]).ok, false);
    assert.equal(validateItems([{ name: "Free", amountMinor: 0 }]).ok, false);
    assert.equal(validateItems([{ name: "Frac", amountMinor: 10.5 }]).ok, false);
  });
  test("discount between 0 and the subtotal", () => {
    assert.deepEqual(invoiceTotals(10000, 2500), { ok: true, subtotalMinor: 10000, discountMinor: 2500, totalMinor: 7500 });
    assert.equal(invoiceTotals(10000, 10000).totalMinor, 0);
    assert.equal(invoiceTotals(10000, 10001).ok, false);
    assert.equal(invoiceTotals(10000, -1).ok, false);
  });
});

describe("invoice status and balance", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  const inv = (over) => ({ totalMinor: 10000, amountPaidMinor: 0, dueDate: new Date("2026-07-01"), voidedAt: null, ...over });
  test("unpaid, partial, paid", () => {
    assert.equal(invoiceState(inv(), now).status, "unpaid");
    assert.equal(invoiceState(inv({ amountPaidMinor: 4000 }), now).status, "partial");
    assert.equal(invoiceState(inv({ amountPaidMinor: 10000 }), now).status, "paid");
    assert.equal(invoiceState(inv({ amountPaidMinor: 4000 }), now).balanceMinor, 6000);
  });
  test("overdue only while a balance remains after the due date", () => {
    assert.equal(invoiceState(inv({ dueDate: new Date("2026-06-01") }), now).overdue, true);
    assert.equal(invoiceState(inv({ dueDate: new Date("2026-06-01"), amountPaidMinor: 10000 }), now).overdue, false);
    assert.equal(invoiceState(inv(), now).overdue, false);
  });
  test("a void invoice owes nothing", () => {
    assert.deepEqual(invoiceState(inv({ voidedAt: new Date() }), now), { status: "void", overdue: false, balanceMinor: 0 });
  });
  test("balance never goes negative; numbering", () => {
    assert.equal(balanceMinor(100, 150), 0);
    assert.equal(formatNumber("INV", 42), "INV-000042");
  });
});

describe("collection summary", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  test("totals ignore void invoices and split overdue", () => {
    const rows = [
      { totalMinor: 10000, amountPaidMinor: 10000, dueDate: new Date("2026-06-01"), voidedAt: null },
      { totalMinor: 20000, amountPaidMinor: 5000, dueDate: new Date("2026-06-01"), voidedAt: null },
      { totalMinor: 30000, amountPaidMinor: 0, dueDate: new Date("2026-08-01"), voidedAt: null },
      { totalMinor: 99999, amountPaidMinor: 0, dueDate: new Date("2026-06-01"), voidedAt: new Date() },
    ];
    const s = summarizeInvoices(rows, now);
    assert.equal(s.invoicedMinor, 60000);
    assert.equal(s.collectedMinor, 15000);
    assert.equal(s.outstandingMinor, 45000);
    assert.equal(s.overdueMinor, 15000);
    assert.deepEqual(s.counts, { unpaid: 1, partial: 1, paid: 1, overdue: 1 });
  });
});
