import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import feeService from "../../services/feeService.js";
import academicYearService from "../../services/academicYearService.js";
import classService from "../../services/classService.js";
import StatCard from "../../components/dashboard/StatCard.jsx";
import ChartCard from "../../components/ui/ChartCard.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import InvoiceModal from "../../components/fees/InvoiceModal.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

const STATUS_BADGE = { paid: "badge-success", partial: "badge-warning", unpaid: "badge-ghost", void: "badge-error" };

function StructureModal({ years, classes, onClose, onSaved }) {
  const active = years.find((y) => y.status === "active") || years[0];
  const [form, setForm] = useState({ academicYearId: active?._id || "", name: "", classId: "", items: [{ name: "Tuition", amount: "" }] });
  const [saving, setSaving] = useState(false);
  const setItem = (i, patch) => setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)) }));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await feeService.createStructure({ ...form, classId: form.classId || null, items: form.items.map((i) => ({ name: i.name, amount: Number(i.amount) })) });
      toast.success("Fee structure created");
      onSaved();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="New fee structure" widthClass="max-w-xl">
      <form onSubmit={submit} className="space-y-3">
        <label className="form-control"><span className="label-text mb-1">Name (e.g. Term 1 fees)</span>
          <input className="input input-bordered" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Academic year</span>
            <select className="select select-bordered" value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })} required>
              {years.filter((y) => y.status !== "closed").map((y) => <option key={y._id} value={y._id}>{y.name}</option>)}</select></label>
          <label className="form-control"><span className="label-text mb-1">Class (optional)</span>
            <select className="select select-bordered" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">Any class</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
        </div>
        <fieldset className="space-y-2"><legend className="mb-1 text-sm font-semibold">Fee items</legend>
          {form.items.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_8rem_auto] gap-2">
              <input aria-label="Item name" className="input input-bordered input-sm" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} required />
              <input aria-label="Amount" type="number" min="0.01" step="0.01" className="input input-bordered input-sm" value={it.amount} onChange={(e) => setItem(i, { amount: e.target.value })} required />
              <button type="button" className="btn btn-ghost btn-sm text-error" aria-label="Remove item" onClick={() => setForm({ ...form, items: form.items.filter((_, idx) => idx !== i) })}><FiTrash2 /></button>
            </div>
          ))}
          <button type="button" className="btn btn-outline btn-xs" onClick={() => setForm({ ...form, items: [...form.items, { name: "", amount: "" }] })}><FiPlus /> Add item</button>
        </fieldset>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Create"}</button></div>
      </form>
    </Modal>
  );
}

function GenerateModal({ structure, classes, onClose, onDone }) {
  const [classId, setClassId] = useState(structure.classId || "");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await feeService.generate(structure._id, { classId: classId || undefined, dueDate });
      toast.success(`${r.created} invoice(s) created, ${r.skipped} already existed`);
      onDone();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Create invoices: ${structure.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <label className="form-control"><span className="label-text mb-1">Class to bill</span>
          <select className="select select-bordered" value={classId} onChange={(e) => setClassId(e.target.value)} required>
            <option value="">Choose…</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
        <label className="form-control"><span className="label-text mb-1">Due date</span>
          <input type="date" className="input input-bordered" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required /></label>
        <p className="text-xs opacity-60">Students who already have an invoice from this structure are skipped.</p>
        <div className="flex justify-end gap-2"><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>Create invoices</button></div>
      </form>
    </Modal>
  );
}

export default function Fees() {
  const [tab, setTab] = useState("overview");
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [structures, setStructures] = useState(null);
  const [inv, setInv] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const [filters, setFilters] = useState({ status: "", classId: "" });
  const [error, setError] = useState("");
  const [structModal, setStructModal] = useState(false);
  const [genFor, setGenFor] = useState(null);
  const [openInvoice, setOpenInvoice] = useState(null);
  const [delStruct, setDelStruct] = useState(null);

  const loadSummary = useCallback(() => { setError(""); feeService.summary().then(setSummary).catch((e) => setError(e.message)); }, []);
  const loadStructures = useCallback(() => feeService.structures().then((r) => setStructures(r.structures)).catch((e) => setError(e.message)), []);
  const loadInvoices = useCallback((page = 1) => {
    setInv((s) => ({ ...s, loading: true, error: "" }));
    feeService.invoices({ page, limit: 15, status: filters.status || undefined, classId: filters.classId || undefined })
      .then((r) => setInv({ rows: r.invoices, pagination: r.pagination, loading: false, error: "" }))
      .catch((e) => setInv((s) => ({ ...s, loading: false, error: e.message })));
  }, [filters]);

  useEffect(() => { loadSummary(); loadStructures(); academicYearService.list().then((r) => setYears(r.years)).catch(() => {}); classService.list().then((r) => setClasses(r.classes)).catch(() => {}); }, [loadSummary, loadStructures]);
  useEffect(() => { loadInvoices(); }, [loadInvoices]);
  const refresh = () => { loadSummary(); loadInvoices(inv.pagination?.page || 1); loadStructures(); };
  const cur = summary?.currency || "USD";

  const removeStructure = async () => {
    try { await feeService.deleteStructure(delStruct._id); toast.success("Deleted"); setDelStruct(null); loadStructures(); } catch (e) { toast.error(e.message); setDelStruct(null); }
  };

  return (
    <div className="space-y-4">
      <div><h1 className="mb-1 text-2xl font-bold">Fees</h1><p className="opacity-70">Fee structures, invoices, payments and receipts. This is your school&apos;s own money, separate from your platform subscription.</p></div>
      <div role="tablist" className="tabs tabs-boxed w-fit">
        {[["overview", "Overview"], ["invoices", "Invoices"], ["structures", "Fee structures"]].map(([k, l]) => (
          <button key={k} role="tab" className={`tab ${tab === k ? "tab-active" : ""}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={refresh} />}

      {tab === "overview" && summary && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Invoiced" value={formatMoney(summary.summary.invoiced, cur)} />
            <StatCard label="Collected" value={formatMoney(summary.summary.collected, cur)} />
            <StatCard label="Outstanding" value={formatMoney(summary.summary.outstanding, cur)} />
            <StatCard label="Overdue" value={formatMoney(summary.summary.overdue, cur)} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Collected per month" subtitle={summary.summary.collectionRate === null ? "No invoices yet" : `Collection rate ${summary.summary.collectionRate}%`}>
              {summary.byMonth.length === 0 ? <EmptyState title="No payments recorded yet" /> : (
                <ResponsiveContainer width="100%" height="100%"><BarChart data={summary.byMonth}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v) => formatMoney(v, cur)} /><Bar dataKey="collected" name="Collected" fill="#6366f1" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
              )}
            </ChartCard>
            <div className="card bg-base-100 shadow"><div className="card-body p-4"><h2 className="font-semibold">Largest balances</h2>
              {summary.topOutstanding.length === 0 ? <EmptyState title="Nothing outstanding" /> : (
                <div className="table-scroll"><table className="table table-sm"><tbody>
                  {summary.topOutstanding.map((o) => <tr key={o.number}><td>{o.name}</td><td>{o.number}</td><td>{formatDate(o.dueDate)}</td><td className="text-right font-medium">{formatMoney(o.balance, cur)}</td></tr>)}
                </tbody></table></div>
              )}
            </div></div>
          </div>
          {summary.byClass.length > 0 && (
            <div className="card bg-base-100 shadow"><div className="card-body p-4"><h2 className="font-semibold">By class</h2>
              <div className="table-scroll"><table className="table table-sm"><thead><tr><th>Class</th><th>Invoiced</th><th>Collected</th></tr></thead><tbody>
                {summary.byClass.map((c) => <tr key={String(c.classId)}><td>{c.name}</td><td>{formatMoney(c.invoiced, cur)}</td><td>{formatMoney(c.collected, cur)}</td></tr>)}
              </tbody></table></div></div></div>
          )}
        </div>
      )}

      {tab === "invoices" && (
        <div className="card bg-base-100 shadow"><div className="card-body p-4">
          <div className="flex flex-wrap gap-2">
            <select className="select select-bordered select-sm" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} aria-label="Status">
              <option value="">All statuses</option>{["unpaid", "partial", "paid", "void"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <select className="select select-bordered select-sm" value={filters.classId} onChange={(e) => setFilters({ ...filters, classId: e.target.value })} aria-label="Class">
              <option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select>
          </div>
          <DataTable
            loading={inv.loading} error={inv.error} onRetry={() => loadInvoices()} rows={inv.rows} pagination={inv.pagination} onPage={loadInvoices}
            emptyTitle="No invoices" emptyDescription="Create a fee structure, then generate invoices for a class."
            columns={[
              { key: "number", header: "Invoice", render: (r) => <span className="font-medium">{r.number}</span> },
              { key: "student", header: "Student", render: (r) => r.student?.name },
              { key: "due", header: "Due", render: (r) => formatDate(r.dueDate) },
              { key: "total", header: "Total", render: (r) => formatMoney(r.total, r.currency) },
              { key: "balance", header: "Balance", render: (r) => formatMoney(r.balance, r.currency) },
              { key: "status", header: "Status", render: (r) => <span className={`badge badge-sm ${STATUS_BADGE[r.status]}`}>{r.status}{r.overdue ? " · overdue" : ""}</span> },
              { key: "a", header: "", render: (r) => <button className="btn btn-outline btn-xs" onClick={() => setOpenInvoice(r._id)}>Open</button> },
            ]}
          />
        </div></div>
      )}

      {tab === "structures" && (
        <div className="space-y-3">
          <button className="btn btn-primary btn-sm" disabled={years.length === 0} title={years.length === 0 ? "Create an academic year first" : ""} onClick={() => setStructModal(true)}><FiPlus /> New fee structure</button>
          {!structures ? null : structures.length === 0 ? <EmptyState title="No fee structures yet" description="A structure lists the fee items (tuition, books...) you bill a class." /> : (
            <div className="grid gap-4 md:grid-cols-2">
              {structures.map((s) => (
                <div key={s._id} className="card bg-base-100 shadow"><div className="card-body gap-2">
                  <div className="flex items-center justify-between"><h2 className="card-title text-base">{s.name}</h2>{!s.isActive && <span className="badge badge-ghost badge-sm">inactive</span>}</div>
                  <ul className="text-sm">{s.items.map((i) => <li key={i.name} className="flex justify-between"><span>{i.name}</span><span>{formatMoney(i.amount, cur)}</span></li>)}</ul>
                  <p className="font-semibold">Total {formatMoney(s.total, cur)}</p>
                  <div className="card-actions"><button className="btn btn-primary btn-xs" disabled={!s.isActive} onClick={() => setGenFor(s)}>Create invoices</button>
                    <button className="btn btn-ghost btn-xs text-error" onClick={() => setDelStruct(s)}>Delete</button></div>
                </div></div>
              ))}
            </div>
          )}
        </div>
      )}

      {structModal && <StructureModal years={years} classes={classes} onClose={() => setStructModal(false)} onSaved={() => { setStructModal(false); loadStructures(); }} />}
      {genFor && <GenerateModal structure={genFor} classes={classes} onClose={() => setGenFor(null)} onDone={() => { setGenFor(null); refresh(); setTab("invoices"); }} />}
      {openInvoice && <InvoiceModal invoiceId={openInvoice} currency={cur} onClose={() => setOpenInvoice(null)} onChanged={refresh} />}
      <ConfirmDialog open={!!delStruct} title="Delete this fee structure?" message="Not possible once invoices were generated from it (deactivate it instead)." confirmLabel="Delete" onConfirm={removeStructure} onCancel={() => setDelStruct(null)} />
    </div>
  );
}
