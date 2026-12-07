import { Link } from "react-router-dom";
import { FiLock, FiArrowUpCircle } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";

// Shown instead of a feature the current plan does not include (or when a limit
// is reached). Only school admins can change the plan; other roles are told to ask them.
export default function UpgradePrompt({ title = "This feature is not in your plan", message, compact = false }) {
  const { role } = useAuth();
  const { plan } = useSubscription();
  const isAdmin = role === "admin";

  return (
    <div className={`rounded-box border border-primary/30 bg-gradient-to-br from-primary/10 to-secondary/10 ${compact ? "p-4" : "p-6 sm:p-8"}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="rounded-full bg-primary/15 p-2 text-primary"><FiLock /></span>
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-sm opacity-70">
              {message || "Upgrade your subscription to unlock it."}
              {plan && <> You are on the <strong>{plan.name}</strong> plan.</>}
            </p>
          </div>
        </div>
        {isAdmin ? (
          <Link to="/admin/subscription" className="btn btn-primary btn-sm shrink-0">
            <FiArrowUpCircle /> View plans
          </Link>
        ) : (
          <p className="text-sm opacity-70">Ask your school administrator to upgrade.</p>
        )}
      </div>
    </div>
  );
}
