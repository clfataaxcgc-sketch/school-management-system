import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import platformService from "../../services/platformService.js";
import DataTable from "../../components/ui/DataTable.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { formatDate } from "../../utils/format.js";

const STATUS_CLASS = { sent: "badge-success", failed: "badge-error", queued: "badge-info", blocked_quota: "badge-warning" };
const TYPES = ["account_credentials", "registration_confirmation", "password_reset", "other"];

function Overview() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setError("");
    platformService.getEmailStats({ days }).then(setData).catch((e) => setError(e.message));
  }, [days]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <LoadingSkeleton rows={4} />;
  const card = (label, value, cls = "") => (
    <div className="stat bg-base-100 shadow rounded-box p-4"><div className="stat-title">{label}</div><div className={`stat-value text-2xl ${cls}`}>{value}</div></div>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`badge ${data.service.configured ? "badge-success" : "badge-error"}`}>
          Email service: {data.service.configured ? "SMTP configured" : "SMTP not configured"}
        </div>
        <select className="select select-bordered select-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          {[7, 30, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {card("Sent (all time)", data.totals.sent)}
        {card("Failed", data.totals.failed, data.totals.failed ? "text-error" : "")}
        {card("Blocked by quota", data.totals.blocked_quota, data.totals.blocked_quota ? "text-warning" : "")}
        {card("Queued", data.totals.queued)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card bg-base-100 shadow"><div className="card-body p-4">
          <h2 className="font-semibold">Per plan</h2>
          <DataTable rows={data.perPlan} rowKey="slug" emptyTitle="No emails in this period" columns={[
            { key: "plan", header: "Plan", render: (r) => r.plan }, { key: "sent", header: "Sent", render: (r) => r.sent }, { key: "failed", header: "Failed", render: (r) => r.failed },
          ]} />
        </div></div>
        <div className="card bg-base-100 shadow"><div className="card-body p-4">
          <h2 className="font-semibold">Daily consumption</h2>
          <DataTable rows={[...data.daily].reverse()} rowKey="date" emptyTitle="No emails in this period" columns={[
            { key: "date", header: "Day (UTC)", render: (r) => r.date }, { key: "sent", header: "Sent", render: (r) => r.sent }, { key: "failed", header: "Failed", render: (r) => r.failed },
          ]} />
        </div></div>
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <h2 className="font-semibold">Per school</h2>
        <DataTable rows={data.perSchool} rowKey="schoolId" emptyTitle="No emails in this period" columns={[
          { key: "school", header: "School", render: (r) => r.schoolName }, { key: "sent", header: "Sent", render: (r) => r.sent }, { key: "failed", header: "Failed", render: (r) => r.failed },
        ]} />
      </div></div>
    </div>
  );
}

function Logs() {
  const [filters, setFilters] = useState({ status: "", type: "", search: "" });
  const [state, setState] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const [busyId, setBusyId] = useState(null);
  const load = useCallback((page = 1) => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    platformService.getEmailLogs({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page, limit: 15 })
      .then((res) => setState({ rows: res.logs, pagination: res.pagination, loading: false, error: "" }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })));
  }, [filters]);
  useEffect(() => { load(); }, [load]);
  const retry = async (row) => {
    setBusyId(row._id);
    try {
      const res = await platformService.retryEmail(row._id);
      toast[res.emailDelivery.status === "sent" ? "success" : "error"](res.emailDelivery.status === "sent" ? "Email sent" : (res.emailDelivery.error || "Still not delivered"));
      load();
    } catch (e) { toast.error(e.message); } finally { setBusyId(null); }
  };
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select className="select select-bordered select-sm" value={filters.status} onChange={set("status")} aria-label="Status">
          <option value="">All statuses</option>{Object.keys(STATUS_CLASS).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="select select-bordered select-sm" value={filters.type} onChange={set("type")} aria-label="Type">
          <option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input className="input input-bordered input-sm" placeholder="Search recipient email" value={filters.search} onChange={set("search")} />
      </div>
      <div className="card bg-base-100 shadow"><div className="card-body p-4">
        <DataTable loading={state.loading} error={state.error} onRetry={() => load()} rows={state.rows} pagination={state.pagination} onPage={load} emptyTitle="No emails found"
          columns={[
            { key: "createdAt", header: "Date", render: (r) => formatDate(r.createdAt) },
            { key: "school", header: "School", render: (r) => r.schoolId?.schoolName || "—" },
            { key: "to", header: "To", render: (r) => r.recipientEmail },
            { key: "type", header: "Type", render: (r) => r.type },
            { key: "status", header: "Status", render: (r) => <span className={`badge badge-sm ${STATUS_CLASS[r.status] || ""}`}>{r.status}</span> },
            { key: "attempts", header: "Tries", render: (r) => r.attempts },
            { key: "err", header: "Error", render: (r) => r.lastError ? <span className="text-xs text-error">{r.lastError}</span> : "" },
            { key: "actions", header: "", render: (r) => r.status !== "sent" && r.type === "account_credentials" && (
              <button className="btn btn-primary btn-xs" disabled={busyId === r._id} onClick={() => retry(r)}>{busyId === r._id ? <span className="loading loading-spinner loading-xs"></span> : "Retry"}</button>
            ) },
          ]} />
      </div></div>
    </div>
  );
}

function Quotas() {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(null);
  const load = useCallback(() => platformService.getEmailQuotas().then((r) => setPlans(r.plans.map((p) => ({ ...p, dailyLimit: p.dailyLimit ?? "", monthlyLimit: p.monthlyLimit ?? "" })))).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!plans) return <LoadingSkeleton rows={3} />;
  const edit = (id, k, v) => setPlans((ps) => ps.map((p) => (p.id === id ? { ...p, [k]: v } : p)));
  const save = async (p) => {
    setSaving(p.id);
    try {
      // an empty box means "unlimited" (null); no quota is ever assumed
      await platformService.updateEmailQuota(p.id, { dailyLimit: p.dailyLimit === "" ? null : Number(p.dailyLimit), monthlyLimit: p.monthlyLimit === "" ? null : Number(p.monthlyLimit) });
      toast.success(`${p.name}: limits saved`);
    } catch (e) { toast.error(e.message); } finally { setSaving(null); }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm opacity-70">Limits apply to <strong>each school</strong> on the plan. Leave a box empty for unlimited. Emails over the limit are not lost: they are logged as "blocked_quota" and can be retried.</p>
      <div className="grid gap-3 md:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id} className="card bg-base-100 shadow"><div className="card-body p-4 space-y-2">
            <h3 className="font-semibold">{p.name}</h3>
            <label className="form-control"><span className="label-text text-xs">Emails per day, per school</span>
              <input type="number" min="0" step="1" className="input input-bordered input-sm" placeholder="Unlimited" value={p.dailyLimit} onChange={(e) => edit(p.id, "dailyLimit", e.target.value)} /></label>
            <label className="form-control"><span className="label-text text-xs">Emails per month, per school</span>
              <input type="number" min="0" step="1" className="input input-bordered input-sm" placeholder="Unlimited" value={p.monthlyLimit} onChange={(e) => edit(p.id, "monthlyLimit", e.target.value)} /></label>
            <button className="btn btn-primary btn-sm" disabled={saving === p.id} onClick={() => save(p)}>{saving === p.id ? <span className="loading loading-spinner loading-xs"></span> : "Save"}</button>
          </div></div>
        ))}
      </div>
    </div>
  );
}

export default function PlatformEmail() {
  const [tab, setTab] = useState("overview");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="mb-1 text-2xl font-bold">Email</h1>
        <p className="opacity-70">Delivery, usage and per-plan limits.</p>
      </div>
      <div role="tablist" className="tabs tabs-boxed w-fit">
        {[["overview", "Overview"], ["logs", "Delivery logs"], ["quotas", "Quotas"]].map(([k, label]) => (
          <button key={k} role="tab" className={`tab ${tab === k ? "tab-active" : ""}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === "overview" && <Overview />}
      {tab === "logs" && <Logs />}
      {tab === "quotas" && <Quotas />}
    </div>
  );
}
