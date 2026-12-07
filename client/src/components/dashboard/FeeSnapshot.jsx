import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import feeService from "../../services/feeService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { SkeletonLine } from "../ui/LoadingSkeleton.jsx";
import { formatMoney } from "../../utils/format.js";

// Admin: school-wide collected / outstanding / overdue. Student: their own balance.
export default function FeeSnapshot() {
  const { role } = useAuth();
  const { hasFeature } = useSubscription();
  const allowed = hasFeature("fees");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!allowed) return;
    if (role === "admin") feeService.summary().then((r) => setData({ currency: r.currency, ...r.summary })).catch((e) => setError(e.message));
    else feeService.myInvoices().then((r) => {
      const balance = r.invoices.reduce((a, i) => a + i.balance, 0);
      setData({ currency: r.invoices[0]?.currency || "USD", outstanding: balance, overdue: r.invoices.filter((i) => i.overdue).reduce((a, i) => a + i.balance, 0), mine: true });
    }).catch((e) => setError(e.message));
  }, [allowed, role]);

  if (!allowed) return null;
  const cell = (label, value) => <div><p className="text-xs opacity-60">{label}</p><p className="text-xl font-bold">{formatMoney(value, data.currency)}</p></div>;
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body gap-2 p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">{data?.mine ? "My fees" : "Fee collection"}</h2><Link to={`/${role}/fees`} className="link link-primary text-xs">Open</Link></div>
        {error ? <p className="text-sm text-error">{error}</p> : !data ? <SkeletonLine className="h-10 w-full" /> : (
          <div className="grid grid-cols-3 gap-3">
            {!data.mine && cell("Collected", data.collected)}
            {cell("Outstanding", data.outstanding)}
            {cell("Overdue", data.overdue)}
          </div>
        )}
      </div>
    </section>
  );
}
