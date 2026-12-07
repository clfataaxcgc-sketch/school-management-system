import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import parentService from "../../services/parentService.js";
import assignmentService from "../../services/assignmentService.js";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import AttachmentList from "../../components/assignment/AttachmentList.jsx";

const STATUS_BADGE = {
  pending: "badge-ghost",
  submitted: "badge-info",
  late: "badge-warning",
  graded: "badge-success",
};

export default function ChildAssignments() {
  const [children, setChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [loadingChildren, setLoadingChildren] = useState(true);

  const [assignments, setAssignments] = useState([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);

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
    setLoadingAssignments(true);
    assignmentService
      .list({ childId: selectedChildId })
      .then((res) => setAssignments(res.assignments))
      .catch((err) => toast.error(err.message || "Failed to load assignments"))
      .finally(() => setLoadingAssignments(false));
  }, [selectedChildId]);

  if (loadingChildren) return <LoadingSpinner fullScreen />;

  if (children.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-2">Assignments</h1>
        <p className="opacity-60 text-sm">No children are linked to your account yet. Contact the school admin.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <h1 className="text-2xl font-bold">Assignments</h1>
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

      {loadingAssignments ? (
        <LoadingSpinner />
      ) : assignments.length === 0 ? (
        <p className="text-sm opacity-50 py-10 text-center">No assignments yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {assignments.map((a) => (
            <div key={a._id} className="card bg-base-100 shadow">
              <div className="card-body p-4">
                <div className="flex justify-between items-start gap-3">
                  <div>
                    <h3 className="font-semibold">{a.title}</h3>
                    <p className="text-xs opacity-60">
                      {a.subject?.name} • Due {new Date(a.dueDate).toLocaleDateString()}
                    </p>
                  </div>
                  <span className={`badge badge-sm capitalize ${STATUS_BADGE[a.myStatus]}`}>{a.myStatus}</span>
                </div>
                {a.description && <p className="text-sm mt-2 opacity-80">{a.description}</p>}
                <AttachmentList attachments={a.attachments} />
                {a.mySubmission?.status === "graded" && (
                  <div className="mt-3 p-2 bg-base-200 rounded text-sm">
                    <p>
                      Grade: <span className="font-semibold">{a.mySubmission.grade}</span> / {a.maxPoints}
                    </p>
                    {a.mySubmission.feedback && <p className="opacity-70 mt-1">{a.mySubmission.feedback}</p>}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
