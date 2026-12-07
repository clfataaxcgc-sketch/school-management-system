import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import parentService from "../../services/parentService.js";
import gradeService from "../../services/gradeService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import GradeCard from "../../components/grades/GradeCard.jsx";

export default function ChildGrades() {
  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [loadingChildren, setLoadingChildren] = useState(true);

  const [grades, setGrades] = useState([]);
  const [loadingGrades, setLoadingGrades] = useState(false);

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
    setLoadingGrades(true);
    gradeService
      .getMyGrades({ childId: selectedChildId })
      .then((res) => setGrades(res.grades))
      .catch((err) => toast.error(err.message || "Failed to load grades"))
      .finally(() => setLoadingGrades(false));
  }, [selectedChildId]);

  if (loadingChildren) return <LoadingSpinner fullScreen />;

  if (children.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-2">Grades</h1>
        <p className="opacity-60 text-sm">No children are linked to your account yet. Contact the school admin.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <h1 className="text-2xl font-bold">Grades</h1>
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

      {loadingGrades ? (
        <LoadingSpinner />
      ) : grades.length === 0 ? (
        <p className="text-sm opacity-50 py-10 text-center">No grades entered yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {grades.map((g, i) => (
            <GradeCard key={i} grade={g} />
          ))}
        </div>
      )}
    </div>
  );
}
