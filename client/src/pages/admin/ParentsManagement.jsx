import { useEffect, useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { FiPlus, FiEdit2, FiTrash2, FiSearch, FiUsers } from "react-icons/fi";
import parentService from "../../services/parentService.js";
import studentService from "../../services/studentService.js";
import ResendCredentialsButton from "../../components/common/ResendCredentialsButton.jsx";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import Alert from "../../components/common/Alert.jsx";

export default function ParentsManagement() {
  const [parents, setParents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingParent, setEditingParent] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const res = await parentService.list({
          page,
          search: search || undefined,
          status: statusFilter || undefined,
        });
        setParents(res.parents);
        setPagination(res.pagination);
      } catch (err) {
        toast.error(err.message || "Failed to load parents");
      } finally {
        setLoading(false);
      }
    },
    [search, statusFilter]
  );

  useEffect(() => {
    const t = setTimeout(() => load(1), 300);
    return () => clearTimeout(t);
  }, [load]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await parentService.remove(deleteTarget._id);
      toast.success("Parent deleted");
      setDeleteTarget(null);
      load(pagination.page);
    } catch (err) {
      toast.error(err.message || "Failed to delete parent");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Parents</h1>
          <p className="opacity-70 text-sm">{pagination.total} total</p>
        </div>
        <button
          className="btn btn-primary btn-sm"
          onClick={() => {
            setEditingParent(null);
            setFormOpen(true);
          }}
        >
          <FiPlus /> Add Parent
        </button>
      </div>

      <div className="flex flex-wrap gap-3 mb-4">
        <label className="input input-bordered input-sm flex items-center gap-2 w-full sm:w-64">
          <FiSearch className="opacity-50" />
          <input
            className="grow"
            placeholder="Search name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          className="select select-bordered select-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="card bg-base-100 shadow">
        <div className="card-body p-0">
          {loading ? (
            <LoadingSpinner />
          ) : parents.length === 0 ? (
            <p className="text-sm opacity-50 py-10 text-center">No parents found</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Children</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {parents.map((p) => (
                    <tr key={p._id}>
                      <td className="font-medium">
                        {p.user?.firstName} {p.user?.lastName}
                      </td>
                      <td className="opacity-70">{p.user?.email}</td>
                      <td>
                        {p.children?.length ? (
                          <span className="text-xs opacity-70">
                            {p.children.map((c) => `${c.user?.firstName} ${c.user?.lastName}`).join(", ")}
                          </span>
                        ) : (
                          <span className="text-xs opacity-40 flex items-center gap-1">
                            <FiUsers size={12} /> None linked
                          </span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge badge-sm capitalize ${
                            p.user?.status === "active" ? "badge-outline" : "badge-error badge-outline"
                          }`}
                        >
                          {p.user?.status}
                        </span>
                      </td>
                      <td>
                        <div className="flex gap-1 justify-end">
                          <ResendCredentialsButton user={p.user} />
                          <button
                            className="btn btn-ghost btn-xs"
                            onClick={() => {
                              setEditingParent(p);
                              setFormOpen(true);
                            }}
                          >
                            <FiEdit2 />
                          </button>
                          <button className="btn btn-ghost btn-xs text-error" onClick={() => setDeleteTarget(p)}>
                            <FiTrash2 />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {pagination.pages > 1 && (
        <div className="join mt-4 flex justify-center">
          {Array.from({ length: pagination.pages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              className={`join-item btn btn-sm ${p === pagination.page ? "btn-active" : ""}`}
              onClick={() => load(p)}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <ParentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        parent={editingParent}
        onSaved={() => {
          setFormOpen(false);
          load(pagination.page);
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete parent?"
        message={`This permanently deletes ${deleteTarget?.user?.firstName}'s account and parent record, and unlinks their children. This cannot be undone.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
      />
    </div>
  );
}

function ParentFormModal({ open, onClose, parent, onSaved }) {
  const isEdit = !!parent;
  const [serverError, setServerError] = useState("");
  const [studentOptions, setStudentOptions] = useState([]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm();

  useEffect(() => {
    if (!open) return;
    setServerError("");
    reset(
      isEdit
        ? {
            firstName: parent.user?.firstName,
            lastName: parent.user?.lastName,
            email: parent.user?.email,
            phone: parent.user?.phone,
            status: parent.user?.status,
            studentIds: parent.children?.map((c) => c._id) || [],
          }
        : { studentIds: [] }
    );
    studentService
      .list({ limit: 100 })
      .then((res) => setStudentOptions(res.students))
      .catch(() => {});
  }, [open, isEdit, parent, reset]);

  const onSubmit = async (data) => {
    setServerError("");
    try {
      const studentIds = Array.isArray(data.studentIds) ? data.studentIds : [data.studentIds].filter(Boolean);

      if (isEdit) {
        await parentService.update(parent._id, {
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          status: data.status,
        });
        await parentService.updateChildren(parent._id, studentIds);
        toast.success("Parent updated");
      } else {
        const res = await parentService.create({
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          studentIds,
        });
        if (res.emailDelivery?.status === "sent") {
          toast.success("Parent created. Login details were emailed.");
        } else if (res.emailDelivery?.status === "not_sent") {
          toast.success("Parent created.");
        } else {
          toast.error(`Parent created, but the credentials email was not delivered (${res.emailDelivery?.error || "unknown reason"}). It can be resent.`, { duration: 8000 });
        }
      }
      onSaved();
    } catch (err) {
      setServerError(err.message);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? "Edit Parent" : "Add Parent"}>
      <Alert message={serverError} />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 mt-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="form-control">
            <label className="label"><span className="label-text">First Name</span></label>
            <input className="input input-bordered input-sm w-full" {...register("firstName", { required: true })} />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">Last Name</span></label>
            <input className="input input-bordered input-sm w-full" {...register("lastName", { required: true })} />
          </div>
        </div>

        <div className="form-control">
          <label className="label"><span className="label-text">Email</span></label>
          <input
            type="email"
            className="input input-bordered input-sm w-full"
            disabled={isEdit}
            {...register("email", { required: !isEdit })}
          />
        </div>

        <div className="form-control">
          <label className="label"><span className="label-text">Phone</span></label>
          <input className="input input-bordered input-sm w-full" {...register("phone")} />
        </div>

        {isEdit && (
          <div className="form-control">
            <label className="label"><span className="label-text">Status</span></label>
            <select className="select select-bordered select-sm w-full" {...register("status")}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        )}

        <div className="form-control">
          <label className="label"><span className="label-text">Children</span></label>
          <select multiple className="select select-bordered h-28" {...register("studentIds")}>
            {studentOptions.map((s) => (
              <option key={s._id} value={s._id}>
                {s.user?.firstName} {s.user?.lastName} ({s.studentId})
              </option>
            ))}
          </select>
          <span className="text-xs opacity-60 mt-1">Ctrl/Cmd-click to select multiple</span>
        </div>

        <button type="submit" className="btn btn-primary btn-sm w-full" disabled={isSubmitting}>
          {isSubmitting ? <span className="loading loading-spinner loading-sm"></span> : isEdit ? "Save Changes" : "Create Parent"}
        </button>
      </form>
    </Modal>
  );
}
