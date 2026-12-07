import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { FiCheckSquare, FiClipboard } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import teacherService from "../../services/teacherService.js";
import assignmentService from "../../services/assignmentService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import TodayTimetable from "../../components/dashboard/TodayTimetable.jsx";
import UpcomingExams from "../../components/dashboard/UpcomingExams.jsx";

// Messages card is built once that module exists (Phase 8).
export default function TeacherDashboard() {
  const { user } = useAuth();
  const { hasFeature, loaded } = useSubscription();
  const canAssign = hasFeature("assignments");
  const [profile, setProfile] = useState(null);
  const [pendingGrading, setPendingGrading] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!loaded) return;
    // Assignments are only requested when the plan includes them (the server refuses otherwise).
    Promise.all([teacherService.getMe(), canAssign ? assignmentService.list() : Promise.resolve({ assignments: [] })])
      .then(([profileRes, assignmentsRes]) => {
        setProfile(profileRes.teacher);
        const pending = assignmentsRes.assignments.reduce(
          (sum, a) => sum + a.submissionStats.submitted + a.submissionStats.late,
          0
        );
        setPendingGrading(pending);
      })
      .catch((err) => toast.error(err.message || "Failed to load your profile"))
      .finally(() => setLoading(false));
  }, [loaded, canAssign]);

  if (loading) return <LoadingSpinner fullScreen />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold mb-1">Welcome, {user?.firstName}</h1>
        <p className="opacity-70">Teacher Dashboard</p>
      </div>

      <div className="card bg-base-100 shadow">
        <div className="card-body">
          <h2 className="card-title text-base">My Classes</h2>
          {profile?.classes?.length ? (
            <div className="flex flex-wrap gap-2 mt-1">
              {profile.classes.map((c) => (
                <span key={c._id} className="badge badge-outline">
                  {c.name}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm opacity-50">Not yet assigned to any class.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link to="/teacher/attendance" className="card bg-primary text-primary-content shadow hover:shadow-md transition-shadow">
          <div className="card-body flex-row items-center justify-between">
            <div>
              <h2 className="card-title text-base">
                <FiCheckSquare /> Take Attendance
              </h2>
              <p className="text-xs opacity-90">Mark today&apos;s attendance</p>
            </div>
          </div>
        </Link>

        {canAssign && <Link to="/teacher/assignments" className="card bg-base-100 shadow hover:shadow-md transition-shadow">
          <div className="card-body flex-row items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-wide opacity-60">Awaiting Grading</p>
              <p className="text-2xl font-bold">{pendingGrading}</p>
            </div>
            <FiClipboard size={22} className="opacity-40" />
          </div>
        </Link>}
      </div>

      <div className="card bg-base-100 shadow">
        <div className="card-body">
          <h2 className="card-title text-base">My Subjects</h2>
          {profile?.subjects?.length ? (
            <div className="flex flex-wrap gap-2 mt-1">
              {profile.subjects.map((sj) => <span key={sj._id} className="badge badge-secondary badge-outline">{sj.name}</span>)}
            </div>
          ) : (
            <p className="text-sm opacity-50">No subjects assigned yet.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TodayTimetable />
        <UpcomingExams />
      </div>
    </div>
  );
}
