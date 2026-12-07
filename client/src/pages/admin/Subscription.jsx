import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { FiCheck, FiX, FiRefreshCw } from "react-icons/fi";
import subscriptionService from "../../services/subscriptionService.js";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import PlanCard from "../../components/subscription/PlanCard.jsx";
import UsageProgress from "../../components/subscription/UsageProgress.jsx";
import StatusBadge from "../../components/subscription/StatusBadge.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";
import { planHighlights } from "../../utils/plans.js";

// Subscription management for the school admin. Everything shown comes from the
// server; "Upgrade" only STARTS a payment - the plan changes after the server
// has verified that payment.
export default function Subscription() {
  const { loaded, subscription, plan, usage, featureCatalog, paymentsConfigured, scheduledPlan, access, refresh } = useSubscription();
  const [plans, setPlans] = useState([]);
  const [plansError, setPlansError] = useState("");
  const [payments, setPayments] = useState({ rows: [], pagination: null, loading: true, error: "" });
  const [busySlug, setBusySlug] = useState("");
  const [checkout, setCheckout] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const loadPlans = useCallback(() => {
    setPlansError("");
    subscriptionService.getPlans().then((res) => setPlans(res.plans)).catch((err) => setPlansError(err.message));
  }, []);

  const loadPayments = useCallback((page = 1) => {
    setPayments((p) => ({ ...p, loading: true, error: "" }));
    subscriptionService
      .getPayments({ page, limit: 8 })
      .then((res) => setPayments({ rows: res.payments, pagination: res.pagination, loading: false, error: "" }))
      .catch((err) => setPayments((p) => ({ ...p, loading: false, error: err.message })));
  }, []);

  useEffect(() => {
    loadPlans();
    loadPayments();
  }, [loadPlans, loadPayments]);

  const highlights = useMemo(() => planHighlights(plans, featureCatalog), [plans, featureCatalog]);
  const canUsePlan = access?.hasAccess && subscription?.status !== "trialing";

  const startCheckout = async (body, slug) => {
    setBusySlug(slug || "renew");
    try {
      const res = await subscriptionService.checkout(body);
      if (res.scheduledDowngrade) {
        toast.success(res.message);
        await refresh();
      } else {
        setCheckout(res);
        loadPayments();
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusySlug("");
    }
  };

  const doCancel = async () => {
    setCancelling(true);
    try {
      const res = await subscriptionService.cancel();
      toast.success(res.message);
      setConfirmCancel(false);
      await refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCancelling(false);
    }
  };

  const actionFor = (p) => {
    const isCurrent = plan?.slug === p.slug;
    let label = canUsePlan ? (p.monthlyPrice > plan.monthlyPrice ? "Upgrade" : p.monthlyPrice < plan.monthlyPrice ? "Downgrade at renewal" : "Renew") : "Choose plan";
    if (isCurrent && canUsePlan) label = "Renew";
    return (
      <button
        className={`btn w-full ${p.isRecommended ? "btn-primary" : "btn-outline"}`}
        disabled={!!busySlug || (isCurrent && subscription?.status === "cancelled")}
        onClick={() => startCheckout({ planSlug: p.slug }, p.slug)}
      >
        {busySlug === p.slug ? <span className="loading loading-spinner loading-sm" /> : label}
      </button>
    );
  };

  if (!loaded) return <LoadingSkeleton rows={6} />;
  if (!subscription) return <ErrorState message="This school has no subscription yet." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="mb-1 text-2xl font-bold">Subscription</h1>
        <p className="opacity-70">Your plan, usage and billing</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card bg-base-100 shadow">
          <div className="card-body gap-3">
            <div className="flex items-center justify-between">
              <h2 className="card-title">Current plan</h2>
              <StatusBadge status={access?.effectiveStatus || subscription.status} />
            </div>
            <p className="text-3xl font-extrabold">
              {plan.name} <span className="text-base font-normal opacity-60">{formatMoney(plan.monthlyPrice, plan.currency)} / month</span>
            </p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="opacity-60">Started</dt><dd>{formatDate(subscription.startDate)}</dd>
              <dt className="opacity-60">{subscription.status === "trialing" ? "Trial ends" : "Expires"}</dt><dd>{formatDate(subscription.endDate)}</dd>
              <dt className="opacity-60">Renewal date</dt><dd>{formatDate(subscription.nextBillingDate)}</dd>
              <dt className="opacity-60">Payment</dt><dd className="capitalize">{subscription.paymentStatus}</dd>
            </dl>
            {scheduledPlan && <p className="rounded-box bg-warning/10 p-2 text-sm">Switching to <strong>{scheduledPlan.name}</strong> at the next renewal.</p>}
            {subscription.status === "cancelled" && <p className="rounded-box bg-warning/10 p-2 text-sm">Cancelled. You keep access until {formatDate(subscription.endDate)}.</p>}
            <div className="card-actions pt-1">
              {canUsePlan && subscription.status !== "cancelled" && (
                <button className="btn btn-sm btn-outline" disabled={!!busySlug} onClick={() => startCheckout({ renew: true })}>
                  <FiRefreshCw /> Renew now
                </button>
              )}
              {["active", "trialing"].includes(subscription.status) && (
                <button className="btn btn-sm btn-ghost text-error" onClick={() => setConfirmCancel(true)}>Cancel subscription</button>
              )}
            </div>
          </div>
        </section>

        <section className="card bg-base-100 shadow">
          <div className="card-body gap-4">
            <h2 className="card-title">Usage</h2>
            {usage && (
              <>
                <UsageProgress label="Students" used={usage.students.used} limit={usage.students.limit} />
                <UsageProgress label="Teachers" used={usage.teachers.used} limit={usage.teachers.limit} />
                {usage.storage && (
                  <UsageProgress
                    label="File storage (MB)"
                    used={Math.round(usage.storage.usedBytes / 1048576)}
                    limit={usage.storage.limitBytes === null ? null : Math.round(usage.storage.limitBytes / 1048576)}
                  />
                )}
              </>
            )}
            <div>
              <h3 className="mb-2 text-sm font-semibold">Features</h3>
              <ul className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                {featureCatalog.map((f) => {
                  const has = plan.features.includes(f.key);
                  return (
                    <li key={f.key} className={`flex items-start gap-2 ${has ? "" : "opacity-50"}`}>
                      {has ? <FiCheck className="mt-0.5 shrink-0 text-success" /> : <FiX className="mt-0.5 shrink-0" />}
                      <span>{f.label}{f.comingSoon && " (coming soon)"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Plans</h2>
        {plansError ? (
          <ErrorState message={plansError} onRetry={loadPlans} />
        ) : (
          <div className="grid gap-6 pt-3 md:grid-cols-3">
            {plans.map((p, i) => (
              <PlanCard key={p.slug} plan={p} highlights={highlights[i]} current={plan.slug === p.slug} action={actionFor(p)} />
            ))}
          </div>
        )}
      </section>

      <section className="card bg-base-100 shadow">
        <div className="card-body">
          <h2 className="card-title">Payment history</h2>
          <DataTable
            rowKey="id"
            loading={payments.loading}
            error={payments.error}
            onRetry={() => loadPayments()}
            rows={payments.rows}
            pagination={payments.pagination}
            onPage={loadPayments}
            emptyTitle="No payments yet"
            emptyDescription="Payments appear here once you subscribe."
            columns={[
              { key: "createdAt", header: "Date", render: (r) => formatDate(r.createdAt) },
              { key: "reference", header: "Reference", render: (r) => <code className="text-xs">{r.reference}</code> },
              { key: "purpose", header: "Type", render: (r) => <span className="capitalize">{r.purpose}</span> },
              { key: "amount", header: "Amount", render: (r) => formatMoney(r.amount, r.currency) },
              { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </div>
      </section>

      <Modal open={!!checkout} onClose={() => setCheckout(null)} title="Payment pending">
        {checkout && (
          <div className="space-y-3 text-sm">
            <p>
              <strong>{checkout.plan.name}</strong> plan, {formatMoney(checkout.transaction.amount, checkout.transaction.currency)} per month.
            </p>
            <p className="rounded-box bg-base-200 p-3">
              Reference: <code className="font-semibold">{checkout.transaction.reference}</code>
            </p>
            <p className="rounded-box bg-warning/10 p-3">{checkout.paymentStatusNote}</p>
            {!paymentsConfigured && (
              <p className="opacity-70">
                Online card payments are not connected on this platform yet. Your payment is recorded as pending and the platform
                team verifies it manually.
              </p>
            )}
            {checkout.paymentInstructions && <p className="whitespace-pre-line">{checkout.paymentInstructions}</p>}
            <div className="flex justify-end"><button className="btn btn-primary btn-sm" onClick={() => setCheckout(null)}>Done</button></div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel subscription?"
        message="You keep access until the end of the period you already paid for. After that, the school is locked until it subscribes again."
        confirmLabel="Cancel subscription"
        onConfirm={doCancel}
        onCancel={() => setConfirmCancel(false)}
        loading={cancelling}
      />
    </div>
  );
}
