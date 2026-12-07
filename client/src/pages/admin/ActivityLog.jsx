import { useCallback, useEffect, useState } from "react";
import adminService from "../../services/adminService.js";
import DataTable from "../../components/ui/DataTable.jsx";

export default function ActivityLog() {
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    adminService.getActivity({ page, limit: 20 })
      .then((r) => setState({ rows: r.logs, pagination: r.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-4">
      <div><h1 className="mb-1 text-2xl font-bold">Activity log</h1><p className="opacity-70">Sensitive administrative actions in your school</p></div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows} pagination={state.pagination} onPage={load} emptyTitle="No activity recorded yet"
          columns={[
            { key: "t", header: "When", render: (r) => new Date(r.createdAt).toLocaleString() },
            { key: "a", header: "By", render: (r) => r.actor },
            { key: "r", header: "Role", render: (r) => <span className="capitalize">{r.actorRole}</span> },
            { key: "x", header: "Action", render: (r) => <code className="text-xs">{r.action}</code> },
          ]} />
      </div></div>
    </div>
  );
}
