import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import parentService from "../../services/parentService.js";
import attendanceService from "../../services/attendanceService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import AttendanceSummaryCard from "../../components/attendance/AttendanceSummaryCard.jsx";
import AttendanceHistoryTable from "../../components/attendance/AttendanceHistoryTable.jsx";

export default function ChildAttendance() {
  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [loadingChildren, setLoadingChildren] = useState(true);

  const [data, setData] = useState(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);

  useEffect(() => {
    parentService
      .getMe()
      .then((res) => {
        setChildren(res.parent.children);
        if (res.parent.children.length > 0) setSelectedChildId(res.parent.children[0]._id);
      })
      .catch((err) => toast.error(err.message || "Failed to load your profile"))
      .finally(() => setLoadingChildren(false));
  }, []);

  useEffect(() => {
    if (!selectedChildId) return;
    setLoadingAttendance(true);
    attendanceService
      .getMyAttendance({ childId: selectedChildId })
      .then((res) => setData(res))
      .catch((err) => toast.error(err.message || "Failed to load attendance"))
      .finally(() => setLoadingAttendance(false));
  }, [selectedChildId]);

  if (loadingChildren) return <LoadingSpinner fullScreen />;

  if (children.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-2">Attendance</h1>
        <p className="opacity-60 text-sm">No children are linked to your account yet. Contact the school admin.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Attendance</h1>
        {children.length > 1 && (
          <select
            className="select select-bordered select-sm"
            value={selectedChildId}
            onChange={(e) => setSelectedChildId(e.target.value)}
          >
            {children.map((c) => (
              <option key={c._id} value={c._id}>
                {c.user?.firstName} {c.user?.lastName}
              </option>
            ))}
          </select>
        )}
      </div>

      {loadingAttendance || !data ? (
        <LoadingSpinner />
      ) : (
        <>
          <AttendanceSummaryCard percentage={data.percentage} counts={data.counts} />
          <AttendanceHistoryTable history={data.history} />
        </>
      )}
    </div>
  );
}
