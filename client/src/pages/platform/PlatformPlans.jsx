import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import platformService from "../../services/platformService.js";
import Modal from "../../components/common/Modal.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";
import { formatMoney } from "../../utils/format.js";
import { limitText } from "../../utils/plans.js";

// Plans live in MongoDB; the platform owner edits price, limits and features here.
// Changes apply immediately to the server-side checks and are audit-logged.
function EditPlan({ plan, catalog, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: plan.name, description: plan.description || "", monthlyPrice: plan.monthlyPrice,
    maxStudents: plan.limits.maxStudents ?? "", maxTeachers: plan.limits.maxTeachers ?? "",
    isActive: plan.isActive, isRecommended: plan.isRecommended, features: plan.features,
  });
  const [saving, setSaving] = useState(false);
  const toggle = (key) => setForm((f) => ({ ...f, features: f.features.includes(key) ? f.features.filter((k) => k !== key) : [...f.features, key] }));
  const num = (v) => (v === "" ? null : Number(v));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await platformService.updatePlan(plan._id, {
        name: form.name, description: form.description, monthlyPrice: Number(form.monthlyPrice),
        limits: { maxStudents: num(form.maxStudents), maxTeachers: num(form.maxTeachers) },
        isActive: form.isActive, isRecommended: form.isRecommended, features: form.features,
      });
      toast.success("Plan saved");
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Edit ${plan.name}`} widthClass="max-w-2xl">
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Name</span>
            <input className="input input-bordered" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="form-control"><span className="label-text mb-1">Monthly price (USD)</span>
            <input type="number" min="0" step="0.01" className="input input-bordered" value={form.monthlyPrice} onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })} required /></label>
          <label className="form-control"><span className="label-text mb-1">Max students (empty = unlimited)</span>
            <input type="number" min="1" className="input input-bordered" value={form.maxStudents} onChange={(e) => setForm({ ...form, maxStudents: e.target.value })} /></label>
          <label className="form-control"><span className="label-text mb-1">Max teachers (empty = unlimited)</span>
            <input type="number" min="1" className="input input-bordered" value={form.maxTeachers} onChange={(e) => setForm({ ...form, maxTeachers: e.target.value })} /></label>
        </div>
        <label className="form-control"><span className="label-text mb-1">Description</span>
          <input className="input input-bordered" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="flex flex-wrap gap-4">
          <label className="label cursor-pointer gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /><span className="label-text">Active (selectable)</span></label>
          <label className="label cursor-pointer gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={form.isRecommended} onChange={(e) => setForm({ ...form, isRecommended: e.target.checked })} /><span className="label-text">Recommended</span></label>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Features</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {catalog.map((f) => (
              <label key={f.key} className="label cursor-pointer justify-start gap-2 py-1">
                <input type="checkbox" className="checkbox checkbox-xs" checked={form.features.includes(f.key)} onChange={() => toggle(f.key)} />
                <span className="label-text text-sm">{f.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save plan"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function PlatformPlans() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    setError("");
    platformService.getPlans().then(setData).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="mb-1 text-2xl font-bold">Plans</h1>
        <p className="opacity-70">Prices, limits and features that every school is checked against.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => (
          <div key={p._id} className="card bg-base-100 shadow">
            <div className="card-body gap-2">
              <div className="flex items-center justify-between">
                <h2 className="card-title">{p.name}</h2>
                <div className="flex gap-1">
                  {p.isRecommended && <span className="badge badge-primary badge-sm">Recommended</span>}
                  {!p.isActive && <span className="badge badge-ghost badge-sm">Inactive</span>}
                </div>
              </div>
              <p className="text-2xl font-bold">{formatMoney(p.monthlyPrice, p.currency)}<span className="text-sm font-normal opacity-60"> / month</span></p>
              <p className="text-sm opacity-70">{limitText(p.limits.maxStudents, "students")} · {limitText(p.limits.maxTeachers, "teachers")}</p>
              <p className="text-xs opacity-60">{p.features.length} features</p>
              <button className="btn btn-outline btn-sm mt-2" onClick={() => setEditing(p)}>Edit</button>
            </div>
          </div>
        ))}
      </div>
      {editing && <EditPlan plan={editing} catalog={data.featureCatalog} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
