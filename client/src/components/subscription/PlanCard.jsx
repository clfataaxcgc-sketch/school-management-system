import { FiCheck } from "react-icons/fi";
import { formatMoney } from "../../utils/format.js";
import { limitText } from "../../utils/plans.js";

// One pricing card. Used on the public landing page and inside the admin subscription page.
export default function PlanCard({ plan, highlights, action, current = false }) {
  return (
    <div
      className={`relative flex h-full flex-col rounded-2xl border bg-base-100 p-6 shadow-sm transition hover:shadow-lg ${
        plan.isRecommended ? "border-primary ring-2 ring-primary/30" : "border-base-300"
      }`}
    >
      {plan.isRecommended && (
        <span className="badge badge-primary absolute -top-3 left-1/2 -translate-x-1/2 font-semibold uppercase tracking-wide">Recommended</span>
      )}
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold">{plan.name}</h3>
        {current && <span className="badge badge-outline badge-sm">Current plan</span>}
      </div>
      <p className="mt-1 min-h-[2.5rem] text-sm opacity-70">{plan.description}</p>

      <p className="mt-4 flex items-baseline gap-1">
        <span className="text-4xl font-extrabold">{formatMoney(plan.monthlyPrice, plan.currency)}</span>
        <span className="text-sm opacity-60">/ month</span>
      </p>

      <ul className="mt-5 space-y-2 text-sm">
        <li className="flex items-start gap-2 font-medium"><FiCheck className="mt-0.5 shrink-0 text-success" />{limitText(plan.limits.maxStudents, "students")}</li>
        <li className="flex items-start gap-2 font-medium"><FiCheck className="mt-0.5 shrink-0 text-success" />{limitText(plan.limits.maxTeachers, "teachers")}</li>
        {highlights?.previousName && (
          <li className="flex items-start gap-2 opacity-80"><FiCheck className="mt-0.5 shrink-0 text-success" />Everything in {highlights.previousName}, plus:</li>
        )}
        {highlights?.labels.map((label) => (
          <li key={label} className="flex items-start gap-2 opacity-80"><FiCheck className="mt-0.5 shrink-0 text-success" />{label}</li>
        ))}
      </ul>

      {action && <div className="mt-auto pt-6">{action}</div>}
    </div>
  );
}
