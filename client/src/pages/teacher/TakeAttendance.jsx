import { useEffect, useState, useMemo } from "react";
import toast from "react-hot-toast";
import teacherService from "../../services/teacherService.js";
import classService from "../../services/classService.js";
import attendanceService from "../../services/attendanceService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";

const STATUSES = [
  { value: "present", label: "Present", badge: "badge-success" },
  { value: "absent", label: "Absent", badge: "badge-error" },
  { value: "late", label: "Late", badge: "badge-warning" },
  { value: "excused", label: "Excused", badge: "badge-info" },
];

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function TakeAttendance() {
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [date, setDate] = useState(todayISO());

  const [roster, setRoster] = useState([]);
  const [statuses, setStatuses] = useState({}); // studentId -> status
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);

  // A teacher only teaches specific subjects within each of their classes —
  // build that per-class subject list from the Class docs (which know the
  // real subject↔teacher assignment), not just Teacher.subjects globally.
  const [classSubjectMap, setClassSubjectMap] = useState({}); // classId -> [{_id, name, code}]

  useEffect(() => {
    teacherService
      .getMe()
      .then(async (res) => {
        setProfile(res.teacher);
        const map = {};
        await Promise.all(
          res.teacher.classes.map(async (c) => {
            const detail = await classService.get(c._id);
            map[c._id] = detail.class.subjects
              .filter((s) => s.teacher?._id === res.teacher._id)
              .map((s) => s.subject);
          })
        );
        setClassSubjectMap(map);
      })
      .catch((err) => toast.error(err.message || "Failed to load your teacher profile"))
      .finally(() => setLoadingProfile(false));
  }, []);

  const availableSubjects = useMemo(() => classSubjectMap[classId] || [], [classSubjectMap, classId]);

  useEffect(() => {
    if (!classId || !subjectId || !date) {
      setRoster([]);
      return;
    }
    setLoadingRoster(true);
    Promise.all([classService.get(classId), attendanceService.getSession(classId, subjectId, date)])
      .then(([classRes, sessionRes]) => {
        setRoster(classRes.students);
        const initial = {};
        classRes.students.forEach((s) => {
          initial[s._id] = "present"; // sensible default; teacher overrides exceptions
        });
        if (sessionRes.session) {
          sessionRes.session.records.forEach((r) => {
            initial[r.student._id] = r.status;
          });
        }
        setStatuses(initial);
      })
      .catch((err) => toast.error(err.message || "Failed to load roster"))
      .finally(() => setLoadingRoster(false));
  }, [classId, subjectId, date]);

  const setAll = (status) => {
    setStatuses((prev) => {
      const next = { ...prev };
      roster.forEach((s) => {
        next[s._id] = status;
      });
      return next;
    });
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const records = roster.map((s) => ({ studentId: s._id, status: statuses[s._id] || "present" }));
      await attendanceService.take({ classId, subjectId, date, records });
      toast.success("Attendance saved");
    } catch (err) {
      toast.error(err.message || "Failed to save attendance");
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) return <LoadingSpinner fullScreen />;

  if (!profile?.classes?.length) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-2">Take Attendance</h1>
        <p className="opacity-60 text-sm">
          You&apos;re not currently assigned to any class or subject. Ask an admin to assign you on the Classes page.
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Take Attendance</h1>

      <div className="card bg-base-100 shadow mb-6">
        <div className="card-body">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="form-control">
              <label className="label"><span className="label-text">Class</span></label>
              <select
                className="select select-bordered select-sm w-full"
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSubjectId("");
                }}
              >
                <option value="">Select class...</option>
                {profile.classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-control">
              <label className="label"><span className="label-text">Subject</span></label>
              <select
                className="select select-bordered select-sm w-full"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={!classId}
              >
                <option value="">Select subject...</option>
                {availableSubjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-control">
              <label className="label"><span className="label-text">Date</span></label>
              <input
                type="date"
                className="input input-bordered input-sm w-full"
                value={date}
                max={todayISO()}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {loadingRoster ? (
        <LoadingSpinner />
      ) : classId && subjectId ? (
        roster.length === 0 ? (
          <p className="text-sm opacity-50 py-10 text-center">No students assigned to this class yet.</p>
        ) : (
          <div className="card bg-base-100 shadow">
            <div className="card-body">
              <div className="flex justify-end gap-2 mb-3">
                <span className="text-xs opacity-60 self-center mr-1">Mark all:</span>
                {STATUSES.map((s) => (
                  <button key={s.value} className={`btn btn-xs ${s.badge} btn-outline`} onClick={() => setAll(s.value)}>
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((s) => (
                      <tr key={s._id}>
                        <td className="font-medium">
                          {s.user?.firstName} {s.user?.lastName}
                          <span className="opacity-50 text-xs ml-1">({s.studentId})</span>
                        </td>
                        <td>
                          <div className="join">
                            {STATUSES.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                className={`join-item btn btn-xs ${
                                  statuses[s._id] === opt.value ? opt.badge : "btn-outline"
                                }`}
                                onClick={() => setStatuses((prev) => ({ ...prev, [s._id]: opt.value }))}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end mt-4">
                <button className="btn btn-primary btn-sm" onClick={handleSubmit} disabled={saving}>
                  {saving ? <span className="loading loading-spinner loading-xs"></span> : "Save Attendance"}
                </button>
              </div>
            </div>
          </div>
        )
      ) : (
        <p className="text-sm opacity-50 py-10 text-center">Select a class, subject and date to begin.</p>
      )}
    </div>
  );
}
