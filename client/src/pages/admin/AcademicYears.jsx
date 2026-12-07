import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import academicYearService from "../../services/academicYearService.js";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";
import StatusBadge from "../../components/subscription/StatusBadge.jsx";
import { formatDate } from "../../utils/format.js";

const toInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const emptyForm = { name: "", startDate: "", endDate: "", terms: [] };

function YearForm({ year, onClose, onSaved }) {
  const [form, setForm] = useState(
    year
      ? { name: year.name, startDate: toInput(year.startDate), endDate: toInput(year.endDate), terms: year.terms.map((t) => ({ _id: t._id, name: t.name, startDate: toInput(t.startDate), endDate: toInput(t.endDate) })) }
      : emptyForm
  );
  const [saving, setSaving] = useState(false);
  const setTerm = (i, patch) => setForm((f) => ({ ...f, terms: f.terms.map((t, idx) => (idx === i ? { ...t, ...patch } : t)) }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (year) await academicYearService.update(year._id, form);
      else await academicYearService.create(form);
      toast.success("Academic year saved");
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={year ? "Edit academic year" : "New academic year"} widthClass="max-w-2xl">
      <form onSubmit={submit} className="space-y-3">
        <label className="form-control"><span className="label-text mb-1">Name (e.g. 2026/2027)</span>
          <input className="input input-bordered" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Start date</span>
            <input type="date" className="input input-bordered" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required /></label>
          <label className="form-control"><span className="label-text mb-1">End date</span>
            <input type="date" className="input input-bordered" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required /></label>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Terms / semesters</legend>
          {form.terms.map((t, i) => (
            <div key={t._id || i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <input aria-label="Term name" placeholder="Term 1" className="input input-bordered input-sm" value={t.name} onChange={(e) => setTerm(i, { name: e.target.value })} required />
              <input aria-label="Term start" type="date" className="input input-bordered input-sm" value={t.startDate} onChange={(e) => setTerm(i, { startDate: e.target.value })} required />
              <input aria-label="Term end" type="date" className="input input-bordered input-sm" value={t.endDate} onChange={(e) => setTerm(i, { endDate: e.target.value })} required />
              <button type="button" className="btn btn-ghost btn-sm text-error" aria-label="Remove term" onClick={() => setForm({ ...form, terms: form.terms.filter((_, idx) => idx !== i) })}><FiTrash2 /></button>
            </div>
          ))}
          <button type="button" className="btn btn-outline btn-xs" onClick={() => setForm({ ...form, terms: [...form.terms, { name: "", startDate: "", endDate: "" }] })}><FiPlus /> Add term</button>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AcademicYears() {
  const [years, setYears] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new, object = edit
  const [confirm, setConfirm] = useState(null); // { year, action }
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError("");
    academicYearService.list().then((res) => setYears(res.years)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const run = async () => {
    setBusy(true);
    try {
      const { year, action } = confirm;
      if (action === "activate") await academicYearService.activate(year._id);
      if (action === "deactivate") await academicYearService.deactivate(year._id);
      if (action === "delete") await academicYearService.remove(year._id);
      toast.success("Done");
      setConfirm(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const texts = {
    activate: ["Activate this academic year?", "The current active year becomes a closed, read-only historical year. Nothing is deleted."],
    deactivate: ["Close this academic year?", "Its records become read-only history. You can re-activate it later."],
    delete: ["Delete this academic year?", "Only an unused draft year can be deleted."],
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="mb-1 text-2xl font-bold">Academic years</h1><p className="opacity-70">Years, terms and the active year of your school</p></div>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing(null)}><FiPlus /> New academic year</button>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : !years ? <LoadingSkeleton rows={4} /> : years.length === 0 ? (
        <EmptyState title="No academic years yet" description="Create your first academic year, then activate it." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {years.map((y) => (
            <div key={y._id} className="card bg-base-100 shadow">
              <div className="card-body gap-2">
                <div className="flex items-center justify-between"><h2 className="card-title">{y.name}</h2><StatusBadge status={y.status === "active" ? "active" : y.status === "closed" ? "expired" : "pending"} /></div>
                <p className="text-sm opacity-70">{formatDate(y.startDate)} – {formatDate(y.endDate)} · <span className="capitalize">{y.status}</span></p>
                {y.terms.length > 0 && (
                  <ul className="text-sm">{y.terms.map((t) => <li key={t._id}>{t.name}: {formatDate(t.startDate)} – {formatDate(t.endDate)}</li>)}</ul>
                )}
                <div className="card-actions flex-wrap pt-1">
                  {y.status !== "closed" && <button className="btn btn-outline btn-xs" onClick={() => setEditing(y)}>Edit</button>}
                  {y.status !== "active" && <button className="btn btn-primary btn-xs" onClick={() => setConfirm({ year: y, action: "activate" })}>{y.status === "closed" ? "Re-activate" : "Activate"}</button>}
                  {y.status === "active" && <button className="btn btn-outline btn-xs" onClick={() => setConfirm({ year: y, action: "deactivate" })}>Close year</button>}
                  {y.status === "draft" && <button className="btn btn-ghost btn-xs text-error" onClick={() => setConfirm({ year: y, action: "delete" })}>Delete</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing !== undefined && <YearForm year={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); load(); }} />}
      <ConfirmDialog open={!!confirm} title={confirm ? texts[confirm.action][0] : ""} message={confirm ? texts[confirm.action][1] : ""}
        confirmLabel="Confirm" confirmClass="btn-primary" loading={busy} onConfirm={run} onCancel={() => setConfirm(null)} />
    </div>
  );
}
