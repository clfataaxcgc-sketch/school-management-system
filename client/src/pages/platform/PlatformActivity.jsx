import { useCallback, useEffect, useState } from "react";
import platformService from "../../services/platformService.js";
import DataTable from "../../components/ui/DataTable.jsx";

// Audit trail of sensitive actions (plan edits, manual payments, school activation).
export default function PlatformActivity() {
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    platformService.getAuditLogs({ page, limit: 20 })
      .then((res) => setState({ rows: res.logs, pagination: res.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="mb-1 text-2xl font-bold">Activity log</h1>
        <p className="opacity-70">Recent administrative actions on the platform</p>
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable
          loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows}
          pagination={state.pagination} onPage={load} emptyTitle="No activity recorded yet"
          columns={[
            { key: "createdAt", header: "When", render: (r) => new Date(r.createdAt).toLocaleString() },
            { key: "actor", header: "By", render: (r) => (r.actorId ? `${r.actorId.firstName} ${r.actorId.lastName}` : "—") },
            { key: "action", header: "Action", render: (r) => <code className="text-xs">{r.action}</code> },
            { key: "school", header: "School", render: (r) => r.schoolId?.schoolName || "—" },
          ]}
        />
      </div></div>
    </div>
  );
}
