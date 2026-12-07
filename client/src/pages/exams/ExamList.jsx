import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { FiPlus } from "react-icons/fi";
import examService from "../../services/examService.js";
import academicYearService from "../../services/academicYearService.js";
import classService from "../../services/classService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import Modal from "../../components/common/Modal.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";

function CreateExamModal({ years, classes, onClose, onCreated }) {
  const active = years.find((y) => y.status === "active") || years[0];
  const [form, setForm] = useState({ academicYearId: active?._id || "", termId: "", classId: "", name: "", description: "", rankingEnabled: true });
  const [saving, setSaving] = useState(false);
  const year = years.find((y) => y._id === form.academicYearId);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await examService.create({ ...form, termId: form.termId || null });
      toast.success("Examination created");
      onCreated(res.exam);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New examination">
      <form onSubmit={submit} className="space-y-3">
        <label className="form-control"><span className="label-text mb-1">Name (e.g. Midterm)</span>
          <input className="input input-bordered" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label className="form-control"><span className="label-text mb-1">Academic year</span>
          <select className="select select-bordered" value={form.academicYearId} onChange={(e) => setForm({ ...form, academicYearId: e.target.value, termId: "" })} required>
            {years.filter((y) => y.status !== "closed").map((y) => <option key={y._id} value={y._id}>{y.name}</option>)}
          </select></label>
        <label className="form-control"><span className="label-text mb-1">Term (optional)</span>
          <select className="select select-bordered" value={form.termId} onChange={(e) => setForm({ ...form, termId: e.target.value })}>
            <option value="">No specific term</option>
            {(year?.terms || []).map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select></label>
        <label className="form-control"><span className="label-text mb-1">Class</span>
          <select className="select select-bordered" value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} required>
            <option value="">Choose…</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select></label>
        <label className="label cursor-pointer justify-start gap-3"><input type="checkbox" className="checkbox checkbox-sm" checked={form.rankingEnabled} onChange={(e) => setForm({ ...form, rankingEnabled: e.target.checked })} /><span className="label-text">Show student rankings</span></label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Create"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function ExamList() {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const base = `/${role}/exams`;
  const [exams, setExams] = useState(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);

  const load = useCallback(() => {
    setError("");
    examService.list().then((res) => setExams(res.exams)).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!isAdmin) return;
    academicYearService.list().then((r) => setYears(r.years)).catch(() => {});
    classService.list().then((r) => setClasses(r.classes)).catch(() => {});
  }, [isAdmin]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="mb-1 text-2xl font-bold">Examinations</h1><p className="opacity-70">Schedules, marks and results</p></div>
        {isAdmin && <button className="btn btn-primary btn-sm" disabled={years.length === 0} title={years.length === 0 ? "Create an academic year first" : ""} onClick={() => setCreating(true)}><FiPlus /> New examination</button>}
      </div>
      {error ? <ErrorState message={error} onRetry={load} /> : !exams ? <LoadingSkeleton rows={4} /> : exams.length === 0 ? (
        <EmptyState title="No examinations" description={isAdmin ? "Create an examination, then add a paper for each subject." : "Nothing has been published for you yet."} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {exams.map((e) => (
            <Link key={e._id} to={`${base}/${e._id}`} className="card bg-base-100 shadow transition hover:shadow-md">
              <div className="card-body gap-1">
                <h2 className="card-title">{e.name}</h2>
                <p className="text-sm opacity-70">{e.classId?.name} · {e.academicYearId?.name}</p>
                <div className="flex gap-1 pt-1">
                  <span className={`badge badge-sm ${e.published ? "badge-success" : "badge-ghost"}`}>{e.published ? "Schedule published" : "Draft"}</span>
                  {e.resultsPublished && <span className="badge badge-info badge-sm">Results published</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {creating && <CreateExamModal years={years} classes={classes} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />}
    </div>
  );
}
