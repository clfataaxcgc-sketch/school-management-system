import { useCallback, useEffect, useState } from "react";
import platformService from "../../services/platformService.js";
import DataTable from "../../components/ui/DataTable.jsx";
import StatusBadge from "../../components/subscription/StatusBadge.jsx";
import { formatDate } from "../../utils/format.js";

const STATUSES = ["trialing", "active", "cancelled", "expired", "pending_payment", "past_due"];

export default function PlatformSubscriptions() {
  const [status, setStatus] = useState("");
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });

  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    platformService.getSubscriptions({ status: status || undefined, page, limit: 15 })
      .then((res) => setState({ rows: res.subscriptions, pagination: res.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-2xl font-bold">Subscriptions</h1>
          <p className="opacity-70">Every school&apos;s plan and billing status</p>
        </div>
        <select className="select select-bordered select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
        </select>
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable
          loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows}
          pagination={state.pagination} onPage={load} emptyTitle="No subscriptions found"
          columns={[
            { key: "school", header: "School", render: (r) => <span className="font-medium">{r.schoolId?.schoolName || "—"}</span> },
            { key: "plan", header: "Plan", render: (r) => r.planId?.name || "—" },
            { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "paymentStatus", header: "Payment", render: (r) => <span className="capitalize">{r.paymentStatus}</span> },
            { key: "endDate", header: "Expires", render: (r) => formatDate(r.endDate) },
          ]}
        />
      </div></div>
    </div>
  );
}
