import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { FiPlus, FiPrinter } from "react-icons/fi";
import examService from "../../services/examService.js";
import subjectService from "../../services/subjectService.js";
import teacherService from "../../services/teacherService.js";
import parentService from "../../services/parentService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";
import { formatDate } from "../../utils/format.js";

const personName = (t) => (t?.user ? `${t.user.firstName} ${t.user.lastName}` : t?.employeeId || "—");

function PaperModal({ exam, paper, lookups, onClose, onSaved }) {
  const [form, setForm] = useState({
    subjectId: paper?.subjectId?._id || "", teacherId: paper?.teacherId?._id || "", date: paper?.date || "", startTime: paper?.startTime || "09:00",
    endTime: paper?.endTime || "11:00", room: paper?.room || "", maxMarks: paper?.maxMarks ?? 100, passMarks: paper?.passMarks ?? 40,
  });
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, maxMarks: Number(form.maxMarks), passMarks: Number(form.passMarks) };
      if (paper) await examService.updatePaper(exam._id, paper._id, body);
      else await examService.addPaper(exam._id, body);
      toast.success("Paper saved");
      onSaved();
    } catch (err) {
      toast.error(err.message); // conflicts (class / teacher / room) are explained by the server
    } finally {
      setSaving(false);
    }
  };
  const field = (key, label, props = {}) => (
    <label className="form-control"><span className="label-text mb-1">{label}</span>
      <input className="input input-bordered" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} /></label>
  );
  return (
    <Modal open onClose={onClose} title={paper ? "Edit paper" : "Add paper"} widthClass="max-w-xl">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Subject</span>
            <select className="select select-bordered" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} required>
              <option value="">Choose…</option>{lookups.subjects.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select></label>
          <label className="form-control"><span className="label-text mb-1">Teacher</span>
            <select className="select select-bordered" value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })} required>
              <option value="">Choose…</option>{lookups.teachers.map((t) => <option key={t._id} value={t._id}>{personName(t)}</option>)}
            </select></label>
          {field("date", "Date", { type: "date", required: true })}
          {field("room", "Room / location", { maxLength: 60 })}
          {field("startTime", "Starts", { type: "time", required: true })}
          {field("endTime", "Ends", { type: "time", required: true })}
          {field("maxMarks", "Maximum marks", { type: "number", min: 1, required: true })}
          {field("passMarks", "Passing marks", { type: "number", min: 0, required: true })}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Result of one student (shown to students and parents; also used for the admin "student report")
function ResultCard({ report }) {
  const r = report.result;
  return (
    <div className="card bg-base-100 shadow print:shadow-none">
      <div className="card-body gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="card-title">{report.student.name}</h2><p className="text-sm opacity-70">{report.exam.name} · {report.exam.class?.name} · {report.exam.academicYear?.name}</p></div>
          <button className="btn btn-outline btn-xs print:hidden" onClick={() => window.print()}><FiPrinter /> Print</button>
        </div>
        <div className="table-scroll"><table className="table table-sm">
          <thead><tr><th>Subject</th><th>Marks</th><th>%</th><th>Grade</th><th>Result</th></tr></thead>
          <tbody>
            {report.papers.map((p) => {
              const s = r?.subjects.find((x) => x.paperId === String(p._id));
              return (
                <tr key={p._id}>
                  <td>{p.subjectId?.name}</td>
                  <td>{s?.entered ? (s.absent ? "Absent" : `${s.marks} / ${s.maxMarks}`) : "—"}</td>
                  <td>{s?.entered ? s.percentage : "—"}</td><td>{s?.grade || "—"}</td>
                  <td>{s?.entered ? (s.passed ? <span className="text-success">Pass</span> : <span className="text-error">Fail</span>) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {r && (
          <div className="flex flex-wrap gap-4 text-sm">
            <span>Total: <strong>{r.totalMarks} / {r.totalMax}</strong></span>
            <span>Percentage: <strong>{r.percentage ?? "—"}%</strong></span>
            <span>Grade: <strong>{r.grade || "—"}</strong></span>
            <span>Status: <strong className="capitalize">{r.status}</strong></span>
            {report.exam.rankingEnabled && r.rank && <span>Rank: <strong>{r.rank} / {report.classSize}</strong></span>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ExamDetail() {
  const { id } = useParams();
  const { role } = useAuth();
  const navigate = useNavigate();
  const isAdmin = role === "admin";
  const base = `/${role}/exams`;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [lookups, setLookups] = useState({ subjects: [], teachers: [] });
  const [paperModal, setPaperModal] = useState(undefined);
  const [confirm, setConfirm] = useState(null);
  const [children, setChildren] = useState([]);
  const [childId, setChildId] = useState("");
  const [report, setReport] = useState(null);

  const load = useCallback(() => {
    examService.get(id).then(setData).catch((e) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!isAdmin) return;
    subjectService.list().then((r) => setLookups((l) => ({ ...l, subjects: r.subjects }))).catch(() => {});
    teacherService.list({ limit: 100 }).then((r) => setLookups((l) => ({ ...l, teachers: r.teachers }))).catch(() => {});
  }, [isAdmin]);
  useEffect(() => {
    if (role !== "parent") return;
    parentService.getMe().then((r) => { setChildren(r.parent.children); setChildId(r.parent.children[0]?._id || ""); }).catch(() => {});
  }, [role]);

  // Students/parents load their own report once results are published.
  useEffect(() => {
    if (!data?.exam.resultsPublished) return;
    if (role === "student") examService.myReport(id).then(setReport).catch(() => setReport(null));
    if (role === "parent" && childId) examService.studentReport(id, childId).then(setReport).catch(() => setReport(null));
  }, [data, role, childId, id]);

  const act = async (fn, okMessage) => {
    try { await fn(); toast.success(okMessage); load(); } catch (err) {
      if (err.code === "RESULTS_INCOMPLETE") setConfirm({ type: "force", message: err.message });
      else toast.error(err.message);
    }
  };

  if (error) return <ErrorState message={error} onRetry={() => { setError(""); load(); }} />;
  if (!data) return <LoadingSkeleton rows={6} />;
  const { exam, papers } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <Link to={base} className="text-sm opacity-60 hover:underline">← Examinations</Link>
          <h1 className="text-2xl font-bold">{exam.name}</h1>
          <p className="opacity-70">{exam.classId?.name} · {exam.academicYearId?.name} {exam.academicYearId?.status === "closed" && <span className="badge badge-ghost badge-sm">historical</span>}</p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-outline btn-xs" onClick={() => act(() => (exam.published ? examService.unpublish(id) : examService.publish(id)), "Updated")}>{exam.published ? "Unpublish schedule" : "Publish schedule"}</button>
            <button className="btn btn-outline btn-xs" onClick={() => act(() => (exam.resultsPublished ? examService.unpublishResults(id) : examService.publishResults(id)), "Updated")}>{exam.resultsPublished ? "Unpublish results" : "Publish results"}</button>
            <button className="btn btn-ghost btn-xs text-error" onClick={() => setConfirm({ type: "delete" })}>Delete</button>
          </div>
        )}
      </div>

      <div className="card bg-base-100 shadow">
        <div className="card-body gap-3">
          <div className="flex items-center justify-between">
            <h2 className="card-title text-base">Schedule</h2>
            {isAdmin && <button className="btn btn-primary btn-xs" onClick={() => setPaperModal(null)}><FiPlus /> Add paper</button>}
          </div>
          {papers.length === 0 ? <p className="text-sm opacity-60">No papers yet.</p> : (
            <div className="table-scroll"><table className="table table-sm">
              <thead><tr><th>Date</th><th>Time</th><th>Subject</th><th>Teacher</th><th>Room</th><th>Max / Pass</th><th /></tr></thead>
              <tbody>
                {papers.map((p) => (
                  <tr key={p._id}>
                    <td>{formatDate(p.date)}</td><td>{p.startTime}–{p.endTime} <span className="opacity-60">({p.durationMinutes} min)</span></td>
                    <td className="font-medium">{p.subjectId?.name}</td><td>{personName(p.teacherId)}</td><td>{p.room || "—"}</td><td>{p.maxMarks} / {p.passMarks}</td>
                    <td className="whitespace-nowrap print:hidden">
                      {(isAdmin || role === "teacher") && <Link className="btn btn-outline btn-xs" to={`${base}/${id}/papers/${p._id}/marks`}>Marks</Link>}
                      {isAdmin && <button className="btn btn-ghost btn-xs" onClick={() => setPaperModal(p)}>Edit</button>}
                      {isAdmin && <button className="btn btn-ghost btn-xs text-error" onClick={() => setConfirm({ type: "paper", paper: p })}>Remove</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          <button className="btn btn-ghost btn-xs w-fit print:hidden" onClick={() => window.print()}><FiPrinter /> Print schedule</button>
        </div>
      </div>

      {(isAdmin || role === "teacher") && papers.length > 0 && <Link to={`${base}/${id}/report`} className="btn btn-outline btn-sm print:hidden">Class performance report</Link>}

      {role === "parent" && children.length > 1 && (
        <select className="select select-bordered select-sm print:hidden" value={childId} onChange={(e) => setChildId(e.target.value)} aria-label="Child">
          {children.map((c) => <option key={c._id} value={c._id}>{c.user?.firstName} {c.user?.lastName}</option>)}
        </select>
      )}
      {["student", "parent"].includes(role) && (exam.resultsPublished ? (report ? <ResultCard report={report} /> : <LoadingSkeleton rows={4} />) : <p className="text-sm opacity-60">Results have not been published yet.</p>)}

      {paperModal !== undefined && <PaperModal exam={exam} paper={paperModal} lookups={lookups} onClose={() => setPaperModal(undefined)} onSaved={() => { setPaperModal(undefined); load(); }} />}
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.type === "force" ? "Publish with missing marks?" : confirm?.type === "paper" ? "Remove this paper?" : "Delete this examination?"}
        message={confirm?.type === "force" ? `${confirm.message}` : confirm?.type === "paper" ? "Not possible once marks are entered." : "Not possible once results exist."}
        confirmLabel={confirm?.type === "force" ? "Publish anyway" : "Delete"}
        confirmClass={confirm?.type === "force" ? "btn-warning" : "btn-error"}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const c = confirm; setConfirm(null);
          if (c.type === "force") return act(() => examService.publishResults(id, true), "Results published");
          if (c.type === "paper") return act(() => examService.removePaper(id, c.paper._id), "Paper removed");
          try { await examService.remove(id); navigate(base); } catch (err) { toast.error(err.message); }
        }}
      />
    </div>
  );
}
