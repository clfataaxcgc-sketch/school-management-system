import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import parentService from "../../services/parentService.js";
import attendanceService from "../../services/attendanceService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";

// Grades/Assignments cards are built once those modules exist (Phase 6/7).
// Attendance is real, wired up in Phase 5.
export default function ParentDashboard() {
  const { user } = useAuth();
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [attendanceByChild, setAttendanceByChild] = useState({});

  useEffect(() => {
    parentService
      .getMe()
      .then(async (res) => {
        setChildren(res.parent.children);
        const entries = await Promise.all(
          res.parent.children.map(async (c) => {
            try {
              const att = await attendanceService.getMyAttendance({ childId: c._id });
              return [c._id, att.percentage];
            } catch {
              return [c._id, null];
            }
          })
        );
        setAttendanceByChild(Object.fromEntries(entries));
      })
      .catch((err) => toast.error(err.message || "Failed to load your profile"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner fullScreen />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold mb-1">Welcome, {user?.firstName}</h1>
        <p className="opacity-70">Parent Dashboard</p>
      </div>

      {children.length === 0 ? (
        <p className="text-sm opacity-60">No children are linked to your account yet. Contact the school admin.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {children.map((c) => (
            <div key={c._id} className="card bg-base-100 shadow">
              <div className="card-body">
                <h2 className="card-title text-base">
                  {c.user?.firstName} {c.user?.lastName}
                </h2>
                <p className="text-xs opacity-60 -mt-2">{c.studentId}</p>
                <div className="flex items-center justify-between mt-2">
                  <div>
                    <p className="text-xs uppercase tracking-wide opacity-60">Attendance</p>
                    <p className="text-2xl font-bold">
                      {attendanceByChild[c._id] !== null && attendanceByChild[c._id] !== undefined
                        ? `${attendanceByChild[c._id]}%`
                        : "—"}
                    </p>
                  </div>
                  <Link to="/parent/attendance" className="btn btn-outline btn-xs">
                    View history
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link to="/parent/grades" className="card bg-base-100 shadow hover:shadow-md transition-shadow">
          <div className="card-body">
            <h2 className="card-title text-base">Grades</h2>
            <p className="text-sm opacity-60">View your children&apos;s grades by subject</p>
          </div>
        </Link>
        <Link to="/parent/assignments" className="card bg-base-100 shadow hover:shadow-md transition-shadow">
          <div className="card-body">
            <h2 className="card-title text-base">Assignments</h2>
            <p className="text-sm opacity-60">View your children&apos;s assignments and grades</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
