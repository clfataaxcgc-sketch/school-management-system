import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import adminService from "../../services/adminService.js";
import EmptyState from "../ui/EmptyState.jsx";
import { SkeletonLine } from "../ui/LoadingSkeleton.jsx";

const LABELS = {
  "academic_year.activate": "activated an academic year", "academic_year.deactivate": "closed an academic year",
  "exam.delete": "deleted an examination", "exam.results_publish": "published exam results", "exam.results_unpublish": "unpublished exam results",
  "exam.result_correction": "corrected published exam marks", "fee.payment": "recorded a fee payment", "fee.payment_void": "voided a fee payment",
  "fee.discount": "changed an invoice discount", "fee.invoice_void": "voided an invoice",
};

// Latest administrative actions of this school (from the audit log).
export default function RecentActivity({ limit = 6 }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { adminService.getActivity({ limit }).then((r) => setRows(r.logs)).catch((e) => setError(e.message)); }, [limit]);
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body gap-2 p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Recent activity</h2><Link to="/admin/activity" className="link link-primary text-xs">View all</Link></div>
        {error ? <p className="text-sm text-error">{error}</p> : !rows ? <SkeletonLine className="h-10 w-full" /> : rows.length === 0 ? <EmptyState title="No activity recorded yet" /> : (
          <ul className="divide-y divide-base-300 text-sm">
            {rows.map((l) => <li key={l._id} className="flex flex-wrap justify-between gap-2 py-2"><span><span className="font-medium">{l.actor}</span> {LABELS[l.action] || l.action}</span><span className="text-xs opacity-60">{new Date(l.createdAt).toLocaleString()}</span></li>)}
          </ul>
        )}
      </div>
    </section>
  );
}
