import { useEffect, useState } from "react";
import feeService from "../../services/feeService.js";
import InvoiceModal from "../../components/fees/InvoiceModal.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

// A student's own invoices and receipts (read-only).
export default function MyFees() {
  const [state, setState] = useState({ rows: [], loading: true, error: "" });
  const [open, setOpen] = useState(null);
  const load = () => feeService.myInvoices().then((r) => setState({ rows: r.invoices, loading: false, error: "" })).catch((e) => setState({ rows: [], loading: false, error: e.message }));
  useEffect(() => { load(); }, []);
  const owed = state.rows.reduce((a, r) => a + r.balance, 0);

  return (
    <div className="space-y-4">
      <div><h1 className="mb-1 text-2xl font-bold">My fees</h1><p className="opacity-70">Invoices and receipts</p></div>
      {state.rows.length > 0 && <div className="rounded-box bg-base-100 p-4 shadow"><p className="text-xs opacity-60">Total balance</p><p className="text-2xl font-bold">{formatMoney(owed, state.rows[0].currency)}</p></div>}
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable loading={state.loading} error={state.error} onRetry={load} rows={state.rows} emptyTitle="No invoices" emptyDescription="Your school has not issued any invoice to you."
          columns={[
            { key: "number", header: "Invoice", render: (r) => r.number },
            { key: "due", header: "Due", render: (r) => formatDate(r.dueDate) },
            { key: "total", header: "Total", render: (r) => formatMoney(r.total, r.currency) },
            { key: "balance", header: "Balance", render: (r) => formatMoney(r.balance, r.currency) },
            { key: "status", header: "Status", render: (r) => <span className="capitalize">{r.status}{r.overdue ? " · overdue" : ""}</span> },
            { key: "a", header: "", render: (r) => <button className="btn btn-outline btn-xs" onClick={() => setOpen(r._id)}>Open</button> },
          ]} />
      </div></div>
      {open && <InvoiceModal invoiceId={open} readOnly onClose={() => setOpen(null)} />}
    </div>
  );
}
