import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import feeService from "../../services/feeService.js";
import Modal from "../common/Modal.jsx";
import LoadingSkeleton from "../ui/LoadingSkeleton.jsx";
import ReceiptModal from "./ReceiptModal.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

const METHODS = ["cash", "bank_transfer", "mobile_money", "cheque", "other"];

// Invoice details + payments. Staff can record/void payments, change the discount or void the invoice;
// a student sees the same screen read-only (`readOnly`).
export default function InvoiceModal({ invoiceId, currency, readOnly = false, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [pay, setPay] = useState({ amount: "", method: "cash", reference: "" });
  const [discount, setDiscount] = useState("");
  const [receiptId, setReceiptId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    feeService.invoice(invoiceId).then((r) => { setData(r); setPay((p) => ({ ...p, amount: r.invoice.balance || "" })); setDiscount(r.invoice.discount || ""); }).catch((e) => setError(e.message));
  }, [invoiceId]);
  useEffect(load, [load]);

  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast.success(ok); load(); onChanged?.(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (error) return <Modal open onClose={onClose} title="Invoice"><p className="text-error">{error}</p></Modal>;
  if (!data) return <Modal open onClose={onClose} title="Invoice"><LoadingSkeleton rows={6} /></Modal>;
  const { invoice: inv, payments, student } = data;
  const cur = inv.currency || currency;

  return (
    <Modal open onClose={onClose} title={`Invoice ${inv.number}`} widthClass="max-w-2xl">
      <div className="space-y-4 text-sm">
        <p>{student.name} ({student.code}) · due {formatDate(inv.dueDate)} · <span className="capitalize font-semibold">{inv.status}{inv.overdue ? " (overdue)" : ""}</span></p>
        <div className="table-scroll"><table className="table table-sm">
          <tbody>
            {inv.items.map((i) => <tr key={i.name}><td>{i.name}</td><td className="text-right">{formatMoney(i.amount, cur)}</td></tr>)}
            {inv.discount > 0 && <tr><td>Discount {inv.discountReason && `(${inv.discountReason})`}</td><td className="text-right">−{formatMoney(inv.discount, cur)}</td></tr>}
            <tr className="font-bold"><td>Total</td><td className="text-right">{formatMoney(inv.total, cur)}</td></tr>
            <tr><td>Paid</td><td className="text-right">{formatMoney(inv.amountPaid, cur)}</td></tr>
            <tr className="font-bold"><td>Balance</td><td className="text-right">{formatMoney(inv.balance, cur)}</td></tr>
          </tbody>
        </table></div>

        <div>
          <h3 className="mb-1 font-semibold">Payments</h3>
          {payments.length === 0 ? <p className="opacity-60">No payments yet.</p> : (
            <ul className="divide-y divide-base-300">
              {payments.map((p) => (
                <li key={p._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className={p.voidedAt ? "line-through opacity-50" : ""}>{p.receiptNumber} · {formatDate(p.receivedAt)} · {formatMoney(p.amount, cur)} · <span className="capitalize">{p.method.replace("_", " ")}</span></span>
                  <span className="flex gap-1">
                    <button className="btn btn-ghost btn-xs" onClick={() => setReceiptId(p._id)}>Receipt</button>
                    {!readOnly && !p.voidedAt && <button className="btn btn-ghost btn-xs text-error" disabled={busy} onClick={() => run(() => feeService.voidPayment(p._id, "Voided by staff"), "Payment voided")}>Void</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!readOnly && !inv.voidedAt && (
          <>
            {inv.balance > 0 && (
              <form className="grid gap-2 rounded-box bg-base-200 p-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); run(() => feeService.pay(inv._id, { amount: Number(pay.amount), method: pay.method, reference: pay.reference }), "Payment recorded"); }}>
                <input aria-label="Amount" type="number" min="0.01" step="0.01" max={inv.balance} className="input input-bordered input-sm" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} required />
                <select aria-label="Method" className="select select-bordered select-sm" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                  {METHODS.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}
                </select>
                <input aria-label="Reference" placeholder="Reference (optional)" className="input input-bordered input-sm" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
                <button className="btn btn-primary btn-sm" disabled={busy}>Record payment</button>
              </form>
            )}
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => feeService.discount(inv._id, { discount: Number(discount || 0), reason: "Discount" }), "Discount updated"); }}>
              <label className="form-control"><span className="label-text text-xs">Discount</span>
                <input type="number" min="0" step="0.01" className="input input-bordered input-sm w-32" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
              <button className="btn btn-outline btn-sm" disabled={busy}>Apply discount</button>
              {inv.amountPaid === 0 && <button type="button" className="btn btn-ghost btn-sm text-error ml-auto" disabled={busy} onClick={() => run(() => feeService.voidInvoice(inv._id, "Voided by staff"), "Invoice voided")}>Void invoice</button>}
            </form>
          </>
        )}
      </div>
      {receiptId && <ReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />}
    </Modal>
  );
}
