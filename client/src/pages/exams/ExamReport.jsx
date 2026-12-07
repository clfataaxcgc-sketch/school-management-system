import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FiPrinter } from "react-icons/fi";
import examService from "../../services/examService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";

export default function ExamReport() {
  const { id } = useParams();
  const { role } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { examService.classReport(id).then(setData).catch((e) => setError(e.message)); }, [id]);

  if (error) return <ErrorState message={error} />;
  if (!data) return <LoadingSkeleton rows={6} />;
  const { exam, papers, rows, subjectStats, summary } = data;
  const subjectName = (paperId) => papers.find((p) => String(p._id) === String(paperId))?.subjectId?.name || "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to={`/${role}/exams/${id}`} className="text-sm opacity-60 hover:underline print:hidden">← Back to examination</Link>
          <h1 className="text-2xl font-bold">{exam.name}: class performance</h1>
        </div>
        <button className="btn btn-outline btn-sm print:hidden" onClick={() => window.print()}><FiPrinter /> Print</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Students", summary.students], ["Results complete", summary.complete], ["Pass rate", summary.passRate === null ? "—" : `${summary.passRate}%`], ["Average", summary.averagePercentage === null ? "—" : `${summary.averagePercentage}%`]].map(([label, value]) => (
          <div key={label} className="rounded-box bg-base-100 p-4 shadow"><p className="text-xs opacity-60">{label}</p><p className="text-2xl font-bold">{value}</p></div>
        ))}
      </div>

      <div className="card bg-base-100 shadow"><div className="card-body p-3 sm:p-5">
        <h2 className="font-semibold">By subject</h2>
        <div className="table-scroll"><table className="table table-sm">
          <thead><tr><th>Subject</th><th>Entered</th><th>Absent</th><th>Average</th><th>Highest</th><th>Lowest</th><th>Pass rate</th></tr></thead>
          <tbody>{subjectStats.map((s) => <tr key={s.paperId}><td>{subjectName(s.paperId)}</td><td>{s.entered}</td><td>{s.absent}</td><td>{s.average ?? "—"}</td><td>{s.highest ?? "—"}</td><td>{s.lowest ?? "—"}</td><td>{s.passRate === null ? "—" : `${s.passRate}%`}</td></tr>)}</tbody>
        </table></div>
      </div></div>

      <div className="card bg-base-100 shadow"><div className="card-body p-3 sm:p-5">
        <h2 className="font-semibold">Students</h2>
        <div className="table-scroll"><table className="table table-sm">
          <thead><tr>{exam.rankingEnabled && <th>Rank</th>}<th>Student</th><th>Total</th><th>%</th><th>Grade</th><th>Status</th></tr></thead>
          <tbody>
            {[...rows].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.name.localeCompare(b.name)).map((r) => (
              <tr key={r.studentId}>
                {exam.rankingEnabled && <td>{r.rank ?? "—"}</td>}
                <td>{r.name}</td><td>{r.totalMarks} / {r.totalMax}</td><td>{r.percentage ?? "—"}</td><td>{r.grade || "—"}</td>
                <td className="capitalize">{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div></div>
    </div>
  );
}
