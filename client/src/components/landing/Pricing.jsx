import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiCheck, FiMinus } from "react-icons/fi";
import subscriptionService from "../../services/subscriptionService.js";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";
import PlanCard from "../subscription/PlanCard.jsx";
import ErrorState from "../ui/ErrorState.jsx";
import { SkeletonCard } from "../ui/LoadingSkeleton.jsx";
import { planHighlights, limitText } from "../../utils/plans.js";

// Pricing + comparison table. Everything shown comes from the database through
// GET /api/plans, so changing a plan in the platform dashboard changes this page.
export default function Pricing() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    subscriptionService.getPlans().then(setData).catch((e) => setError(e.message || "Could not load plans"));
  }, []);
  useEffect(load, [load]);

  const highlights = useMemo(() => (data ? planHighlights(data.plans, data.featureCatalog) : []), [data]);
  const groups = useMemo(() => {
    if (!data) return [];
    const map = new Map();
    data.featureCatalog.forEach((f) => map.set(f.group, [...(map.get(f.group) || []), f]));
    return [...map.entries()];
  }, [data]);

  return (
    <section id="pricing" className="bg-base-200 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="Pricing" title="Simple monthly plans" description="Pick the plan that fits your school. Upgrade, downgrade or cancel whenever you need to." />

        {error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !data ? (
          <div className="grid gap-6 md:grid-cols-3">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
        ) : (
          <>
            <div className="grid gap-8 pt-3 md:grid-cols-3">
              {data.plans.map((plan, i) => (
                <Reveal key={plan.slug} delay={i * 90}>
                  <PlanCard
                    plan={plan}
                    highlights={highlights[i]}
                    action={<Link to={`/register?plan=${plan.slug}`} className={`btn w-full ${plan.isRecommended ? "btn-primary" : "btn-outline"}`}>Get Started</Link>}
                  />
                </Reveal>
              ))}
            </div>

            <Reveal className="mt-16">
              <h3 className="mb-4 text-center text-xl font-bold">Compare plans</h3>
              <div className="table-scroll rounded-2xl border border-base-300 bg-base-100">
                <table className="table min-w-[560px]">
                  <thead>
                    <tr>
                      <th className="w-1/2">Feature</th>
                      {data.plans.map((p) => <th key={p.slug} className="text-center">{p.name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="font-medium">Students</td>
                      {data.plans.map((p) => <td key={p.slug} className="text-center">{limitText(p.limits.maxStudents, "").replace("Up to ", "").trim() || "Unlimited"}</td>)}
                    </tr>
                    <tr>
                      <td className="font-medium">Teachers</td>
                      {data.plans.map((p) => <td key={p.slug} className="text-center">{limitText(p.limits.maxTeachers, "").replace("Up to ", "").trim() || "Unlimited"}</td>)}
                    </tr>
                    {groups.map(([group, features]) => [
                      <tr key={group} className="bg-base-200/60"><td colSpan={data.plans.length + 1} className="text-xs font-semibold uppercase tracking-wide opacity-70">{group}</td></tr>,
                      ...features.map((f) => (
                        <tr key={f.key}>
                          <td>{f.label}{f.comingSoon && <span className="badge badge-ghost badge-xs ml-2">soon</span>}</td>
                          {data.plans.map((p) => (
                            <td key={p.slug} className="text-center">
                              {p.features.includes(f.key)
                                ? <FiCheck className="mx-auto text-success" aria-label="Included" />
                                : <FiMinus className="mx-auto opacity-30" aria-label="Not included" />}
                            </td>
                          ))}
                        </tr>
                      )),
                    ])}
                  </tbody>
                </table>
              </div>
            </Reveal>
          </>
        )}
      </div>
    </section>
  );
}
