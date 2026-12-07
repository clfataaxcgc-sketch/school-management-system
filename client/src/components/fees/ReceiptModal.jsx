import { useEffect, useState } from "react";
import { FiPrinter } from "react-icons/fi";
import feeService from "../../services/feeService.js";
import Modal from "../common/Modal.jsx";
import LoadingSkeleton from "../ui/LoadingSkeleton.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

// Printable receipt for one payment.
export default function ReceiptModal({ paymentId, onClose }) {
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    feeService.receipt(paymentId).then((r) => setReceipt(r.receipt)).catch((e) => setError(e.message));
  }, [paymentId]);

  return (
    <Modal open onClose={onClose} title="Receipt">
      {error ? <p className="text-error">{error}</p> : !receipt ? <LoadingSkeleton rows={5} /> : (
        <div className="space-y-3 text-sm" id="receipt-print">
          <div className="text-center">
            <p className="text-lg font-bold">{receipt.school.name}</p>
            {receipt.school.address && <p className="opacity-70">{receipt.school.address}</p>}
            {receipt.school.phone && <p className="opacity-70">{receipt.school.phone}</p>}
          </div>
          <div className="flex justify-between border-y border-base-300 py-2">
            <span>Receipt <strong>{receipt.receiptNumber}</strong></span>
            <span>{formatDate(receipt.receivedAt)}</span>
          </div>
          <dl className="grid grid-cols-2 gap-y-1">
            <dt className="opacity-60">Student</dt><dd>{receipt.student.name} ({receipt.student.code})</dd>
            <dt className="opacity-60">Invoice</dt><dd>{receipt.invoiceNumber}</dd>
            <dt className="opacity-60">Method</dt><dd className="capitalize">{receipt.method.replace("_", " ")}</dd>
            {receipt.reference && (<><dt className="opacity-60">Reference</dt><dd>{receipt.reference}</dd></>)}
            <dt className="opacity-60">Invoice total</dt><dd>{formatMoney(receipt.invoiceTotal, receipt.currency)}</dd>
            <dt className="opacity-60">Balance after</dt><dd>{formatMoney(receipt.invoiceBalance, receipt.currency)}</dd>
          </dl>
          <p className="rounded-box bg-base-200 p-3 text-center text-lg font-bold">Amount received: {formatMoney(receipt.amount, receipt.currency)}</p>
          {receipt.voidedAt && <p className="text-center font-semibold text-error">VOID: {receipt.voidReason || "reversed"}</p>}
          <div className="flex justify-end print:hidden"><button className="btn btn-outline btn-sm" onClick={() => window.print()}><FiPrinter /> Print</button></div>
        </div>
      )}
    </Modal>
  );
}
