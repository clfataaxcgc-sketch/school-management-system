const STYLES = {
  active: "badge-success", trialing: "badge-info", cancelled: "badge-warning", expired: "badge-error",
  past_due: "badge-error", pending_payment: "badge-warning", succeeded: "badge-success",
  pending: "badge-warning", failed: "badge-error",
};
const LABELS = { trialing: "Trial", past_due: "Past due", pending_payment: "Payment pending" };

export default function StatusBadge({ status }) {
  const label = LABELS[status] || String(status).replace(/_/g, " ");
  return <span className={`badge badge-sm capitalize ${STYLES[status] || "badge-ghost"}`}>{label}</span>;
}
