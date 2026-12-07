import { Link } from "react-router-dom";
import { FiAlertCircle, FiClock } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";

const daysLeft = (date) => Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);

// Thin banner at the top of every school page: expired subscription, or a trial about to end.
export default function SubscriptionBanner() {
  const { role } = useAuth();
  const { loaded, access, subscription } = useSubscription();
  if (!loaded || !subscription) return null;
  const isAdmin = role === "admin";

  if (!access.hasAccess) {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-box border border-error/40 bg-error/10 p-3 text-sm">
        <span className="flex items-center gap-2"><FiAlertCircle className="text-error" /> Your subscription is not active, so most features are locked.</span>
        {isAdmin ? <Link to="/admin/subscription" className="btn btn-error btn-xs">Renew now</Link> : <span className="opacity-70">Contact your school administrator.</span>}
      </div>
    );
  }
  if (subscription.status === "trialing" && daysLeft(subscription.endDate) <= 7) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-box border border-info/40 bg-info/10 p-3 text-sm">
        <span className="flex items-center gap-2"><FiClock className="text-info" /> Your trial ends in {Math.max(daysLeft(subscription.endDate), 0)} day(s).</span>
        {isAdmin && <Link to="/admin/subscription" className="btn btn-info btn-xs">Choose a plan</Link>}
      </div>
    );
  }
  return null;
}
