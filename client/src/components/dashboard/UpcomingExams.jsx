import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import examService from "../../services/examService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import EmptyState from "../ui/EmptyState.jsx";
import { SkeletonLine } from "../ui/LoadingSkeleton.jsx";
import { formatDate } from "../../utils/format.js";

// The next examination papers (the server only returns what this user may see).
export default function UpcomingExams() {
  const { role } = useAuth();
  const { hasFeature } = useSubscription();
  const allowed = hasFeature("exams");
  const [state, setState] = useState({ loading: true, rows: [], error: "" });

  useEffect(() => {
    if (!allowed) return;
    const today = new Date().toISOString().slice(0, 10);
    examService.schedule().then((r) => {
      const rows = r.schedule.filter((p) => p.date >= today).slice(0, 5);
      setState({ loading: false, rows, error: "" });
    }).catch((e) => setState({ loading: false, rows: [], error: e.message }));
  }, [allowed]);

  if (!allowed) return null;
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body gap-2 p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Upcoming examinations</h2><Link to={`/${role}/exams`} className="link link-primary text-xs">All examinations</Link></div>
        {state.loading ? <SkeletonLine className="h-10 w-full" /> : state.error ? <p className="text-sm text-error">{state.error}</p> : state.rows.length === 0 ? (
          <EmptyState title="No upcoming examinations" />
        ) : (
          <ul className="divide-y divide-base-300 text-sm">
            {state.rows.map((p) => (
              <li key={p._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{p.subjectId?.name}</span> · {p.exam?.name} · {p.exam?.class?.name}</span>
                <span className="opacity-70">{formatDate(p.date)} {p.startTime}–{p.endTime}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
