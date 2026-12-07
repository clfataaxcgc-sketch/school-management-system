import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import timetableService from "../../services/timetableService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import EmptyState from "../ui/EmptyState.jsx";
import { SkeletonLine } from "../ui/LoadingSkeleton.jsx";

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const teacherName = (t) => (t?.user ? `${t.user.firstName} ${t.user.lastName}` : "");

// Today's lessons from the PUBLISHED timetable. Teachers see their own lessons, students their class
// (the server scopes the data; nothing here widens access).
export default function TodayTimetable() {
  const { role } = useAuth();
  const { hasFeature } = useSubscription();
  const allowed = hasFeature("timetable");
  const [state, setState] = useState({ loading: true, lessons: [], error: "" });

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    (async () => {
      try {
        const { timetables } = await timetableService.list();
        const published = timetables.find((t) => t.status === "published");
        if (!published) return !cancelled && setState({ loading: false, lessons: [], error: "" });
        const day = DAY_KEYS[new Date().getDay()];
        const { timetable, entries } = await timetableService.get(published._id, { day, ...(role === "teacher" ? { mine: true } : {}) });
        const order = Object.fromEntries(timetable.periods.map((p, i) => [String(p._id), { i, p }]));
        const lessons = entries
          .map((e) => ({ ...e, period: order[String(e.periodId)]?.p, idx: order[String(e.periodId)]?.i ?? 0 }))
          .sort((a, b) => a.idx - b.idx);
        if (!cancelled) setState({ loading: false, lessons, error: "" });
      } catch (e) {
        if (!cancelled) setState({ loading: false, lessons: [], error: e.message });
      }
    })();
    return () => { cancelled = true; };
  }, [allowed, role]);

  if (!allowed) return null;
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body gap-2 p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Today&apos;s timetable</h2><Link to={`/${role}/timetable`} className="link link-primary text-xs">Full timetable</Link></div>
        {state.loading ? <SkeletonLine className="h-10 w-full" /> : state.error ? <p className="text-sm text-error">{state.error}</p> : state.lessons.length === 0 ? (
          <EmptyState title="No lessons today" />
        ) : (
          <ul className="divide-y divide-base-300 text-sm">
            {state.lessons.map((l) => (
              <li key={l._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{l.subjectId?.name}</span> · {l.classId?.name}{role === "student" && teacherName(l.teacherId) ? ` · ${teacherName(l.teacherId)}` : ""}</span>
                <span className="opacity-70">{l.period?.startTime}–{l.period?.endTime}{l.room ? ` · Room ${l.room}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
