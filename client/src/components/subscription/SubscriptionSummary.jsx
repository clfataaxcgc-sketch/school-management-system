import { Link } from "react-router-dom";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import UsageProgress from "./UsageProgress.jsx";
import StatusBadge from "./StatusBadge.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

// Compact subscription card for the school admin dashboard (plan, usage, upgrade prompt when near a limit).
export default function SubscriptionSummary() {
  const { loaded, plan, subscription, usage, access } = useSubscription();
  if (!loaded || !plan || !subscription) return null;

  const near = usage && ["students", "teachers"].some((k) => usage[k].limit !== null && usage[k].used / usage[k].limit >= 0.8);

  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="card-title text-base">
              {plan.name} plan <StatusBadge status={access?.effectiveStatus || subscription.status} />
            </h2>
            <p className="text-xs opacity-60">
              {formatMoney(plan.monthlyPrice, plan.currency)} / month · {subscription.status === "trialing" ? "trial ends" : "renews / expires"} {formatDate(subscription.endDate)}
            </p>
          </div>
          <Link to="/admin/subscription" className={`btn btn-sm ${near ? "btn-primary" : "btn-outline"}`}>
            {near ? "Upgrade plan" : "Manage subscription"}
          </Link>
        </div>
        {usage && (
          <div className="grid gap-4 sm:grid-cols-2">
            <UsageProgress label="Students" used={usage.students.used} limit={usage.students.limit} />
            <UsageProgress label="Teachers" used={usage.teachers.used} limit={usage.teachers.limit} />
          </div>
        )}
      </div>
    </section>
  );
}
