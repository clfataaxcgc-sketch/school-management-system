import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import examService from "../../services/examService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";

// Marks entry for one paper (admin or the paper's teacher). The server validates every mark
// against the maximum again, so the checks here are only to help the person typing.
export default function MarksEntry() {
  const { id, paperId } = useParams();
  const { role } = useAuth();
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    examService.getPaperResults(id, paperId).then((res) => {
      setData(res);
      setRows(res.roster.map((r) => ({ ...r, marks: r.marks ?? "" })));
    }).catch((e) => setError(e.message));
  }, [id, paperId]);

  if (error) return <ErrorState message={error} />;
  if (!data) return <LoadingSkeleton rows={6} />;
  const max = data.paper.maxMarks;
  const setRow = (i, patch) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const invalid = (r) => !r.absent && r.marks !== "" && (Number(r.marks) < 0 || Number(r.marks) > max || Number.isNaN(Number(r.marks)));

  const save = async () => {
    if (rows.some(invalid)) return toast.error(`Marks must be between 0 and ${max}`);
    const results = rows
      .filter((r) => r.absent || r.marks !== "" || r.entered)
      .map((r) => (r.absent ? { studentId: r.studentId, absent: true } : r.marks === "" ? { studentId: r.studentId, clear: true } : { studentId: r.studentId, marks: Number(r.marks) }));
    if (results.length === 0) return toast.error("Nothing to save");
    setSaving(true);
    try {
      await examService.saveResults(id, paperId, results);
      toast.success("Marks saved");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link to={`/${role}/exams/${id}`} className="text-sm opacity-60 hover:underline">← Back to examination</Link>
      <div><h1 className="text-2xl font-bold">Enter marks</h1><p className="opacity-70">Maximum {max} · passing {data.paper.passMarks}</p></div>
      {data.resultsPublished && <div role="alert" className="rounded-box border border-warning/40 bg-warning/10 p-3 text-sm">Results are published. {role === "admin" ? "Corrections you make are recorded in the audit log." : "Only the school administrator can correct marks now."}</div>}
      <div className="card bg-base-100 shadow"><div className="card-body p-3 sm:p-5">
        <div className="table-scroll"><table className="table table-sm">
          <thead><tr><th>ID</th><th>Student</th><th>Marks (max {max})</th><th>Absent</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.studentId}>
                <td>{r.code}</td><td>{r.name}</td>
                <td><input type="number" min="0" max={max} step="0.5" aria-label={`Marks for ${r.name}`} className={`input input-bordered input-sm w-28 ${invalid(r) ? "input-error" : ""}`} disabled={r.absent} value={r.marks} onChange={(e) => setRow(i, { marks: e.target.value })} /></td>
                <td><input type="checkbox" className="checkbox checkbox-sm" aria-label={`Absent: ${r.name}`} checked={r.absent} onChange={(e) => setRow(i, { absent: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {rows.length === 0 && <p className="text-sm opacity-60">No students are enrolled in this class.</p>}
        <div className="flex justify-end pt-3"><button className="btn btn-primary btn-sm" onClick={save} disabled={saving || (data.resultsPublished && role !== "admin")}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save marks"}</button></div>
      </div></div>
    </div>
  );
}
