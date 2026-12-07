import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import platformService from "../../services/platformService.js";
import DataTable from "../../components/ui/DataTable.jsx";
import StatusBadge from "../../components/subscription/StatusBadge.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

export default function PlatformPayments() {
  const [status, setStatus] = useState("");
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const [target, setTarget] = useState(null); // { payment, action }
  const [busy, setBusy] = useState(false);

  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    platformService.getPayments({ status: status || undefined, page, limit: 15 })
      .then((res) => setState({ rows: res.payments, pagination: res.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    setBusy(true);
    try {
      if (target.action === "confirm") await platformService.confirmPayment(target.payment._id);
      else await platformService.rejectPayment(target.payment._id, "Rejected by platform owner");
      toast.success(target.action === "confirm" ? "Payment confirmed and subscription activated" : "Payment rejected");
      setTarget(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-2xl font-bold">Payments</h1>
          <p className="opacity-70">Confirm only payments you have actually received.</p>
        </div>
        <select className="select select-bordered select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {["pending", "succeeded", "failed", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable
          loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows}
          pagination={state.pagination} onPage={load} emptyTitle="No payments found"
          columns={[
            { key: "createdAt", header: "Date", render: (r) => formatDate(r.createdAt) },
            { key: "school", header: "School", render: (r) => r.schoolId?.schoolName || r.metadata?.schoolName || "—" },
            { key: "plan", header: "Plan", render: (r) => r.planId?.name || "—" },
            { key: "ref", header: "Reference", render: (r) => <code className="text-xs">{r.transactionReference}</code> },
            { key: "amount", header: "Amount", render: (r) => formatMoney(r.amount, r.currency) },
            { key: "provider", header: "Provider", render: (r) => r.provider },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            {
              key: "actions", header: "", render: (r) => r.status === "pending" && (
                <div className="flex gap-1">
                  <button className="btn btn-success btn-xs btn-outline" onClick={() => setTarget({ payment: r, action: "confirm" })}>Confirm</button>
                  <button className="btn btn-error btn-xs btn-outline" onClick={() => setTarget({ payment: r, action: "reject" })}>Reject</button>
                </div>
              ),
            },
          ]}
        />
      </div></div>
      <ConfirmDialog
        open={!!target}
        title={target?.action === "confirm" ? "Confirm payment?" : "Reject payment?"}
        message={target?.action === "confirm"
          ? `This activates the subscription for ${target?.payment.schoolId?.schoolName || target?.payment.metadata?.schoolName}. The action is recorded in the audit log.`
          : "The payment is marked as failed. The school can start a new one."}
        confirmLabel={target?.action === "confirm" ? "Confirm" : "Reject"}
        confirmClass={target?.action === "confirm" ? "btn-success" : "btn-error"}
        loading={busy} onConfirm={run} onCancel={() => setTarget(null)}
      />
    </div>
  );
}
