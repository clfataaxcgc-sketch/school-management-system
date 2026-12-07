import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import platformService from "../../services/platformService.js";
import DataTable from "../../components/ui/DataTable.jsx";
import { formatDate } from "../../utils/format.js";

const STATUS_CLASS = { pending: "badge-warning", activating: "badge-info", active: "badge-success", cancelled: "badge-ghost" };

// Schools that asked to register. A school exists only after its payment was verified; "pending"
// rows are waiting for payment. "Retry activation" finishes a school whose payment was verified
// but whose account creation was interrupted.
export default function PlatformRegistrations() {
  const [status, setStatus] = useState("");
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const [busyId, setBusyId] = useState(null);

  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    platformService.getRegistrations({ status: status || undefined, page, limit: 15 })
      .then((res) => setState({ rows: res.registrations, pagination: res.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const retry = async (row) => {
    setBusyId(row.id);
    try {
      await platformService.retryRegistrationActivation(row.id);
      toast.success("School activated");
      load();
    } catch (e) { toast.error(e.message); } finally { setBusyId(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-2xl font-bold">Registrations</h1>
          <p className="opacity-70">Schools register only after a verified payment.</p>
        </div>
        <select className="select select-bordered select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {Object.keys(STATUS_CLASS).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable
          loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows} rowKey="id"
          pagination={state.pagination} onPage={load} emptyTitle="No registrations found"
          columns={[
            { key: "createdAt", header: "Started", render: (r) => formatDate(r.createdAt) },
            { key: "school", header: "School", render: (r) => <div><div className="font-medium">{r.schoolName}</div><div className="text-xs opacity-60">{r.schoolEmail}</div></div> },
            { key: "admin", header: "Admin email", render: (r) => r.adminEmail },
            { key: "plan", header: "Plan", render: (r) => r.plan?.name || "—" },
            { key: "status", header: "Registration", render: (r) => <span className={`badge badge-sm ${STATUS_CLASS[r.status] || ""}`}>{r.status}</span> },
            { key: "pay", header: "Payment", render: (r) => (<div><span className="badge badge-sm badge-outline">{r.paymentStatus}</span>{r.paymentReference && <div className="text-xs opacity-60 mt-1"><code>{r.paymentReference}</code></div>}</div>) },
            { key: "err", header: "Problem", render: (r) => r.activationError ? <span className="text-error text-xs">{r.activationError}</span> : "" },
            {
              key: "actions", header: "", render: (r) => r.paymentStatus === "succeeded" && r.status !== "active" && (
                <button className="btn btn-primary btn-xs" disabled={busyId === r.id} onClick={() => retry(r)}>
                  {busyId === r.id ? <span className="loading loading-spinner loading-xs"></span> : "Retry activation"}
                </button>
              ),
            },
          ]}
        />
      </div></div>
    </div>
  );
}
