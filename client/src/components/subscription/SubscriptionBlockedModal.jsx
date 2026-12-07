import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import Modal from "../common/Modal.jsx";

// Listens for "subscription:blocked" events (fired by services/api.js when the
// server answers 402/403 with a subscription code). Limit / expired problems open
// an explanation with an upgrade button; a missing feature shows a toast.
export default function SubscriptionBlockedModal() {
  const [event, setEvent] = useState(null);
  const navigate = useNavigate();
  const { role } = useAuth();
  const { plan, refresh } = useSubscription();

  useEffect(() => {
    const handler = (e) => {
      const detail = e.detail;
      if (detail.code === "FEATURE_NOT_AVAILABLE") toast.error(detail.message);
      else setEvent(detail);
      refresh();
    };
    window.addEventListener("subscription:blocked", handler);
    return () => window.removeEventListener("subscription:blocked", handler);
  }, [refresh]);

  if (!event) return null;
  const isAdmin = role === "admin";
  const title = event.code === "PLAN_LIMIT_REACHED" ? "Plan limit reached" : "Subscription inactive";

  return (
    <Modal open onClose={() => setEvent(null)} title={title}>
      <p className="mb-2">{event.message}</p>
      {plan && (
        <p className="mb-4 text-sm opacity-70">
          Current plan: <strong>{plan.name}</strong> (${plan.monthlyPrice}/month)
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className="btn btn-ghost btn-sm" onClick={() => setEvent(null)}>Close</button>
        {isAdmin ? (
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEvent(null);
              navigate("/admin/subscription");
            }}
          >
            {event.code === "SUBSCRIPTION_INACTIVE" ? "Renew subscription" : "Upgrade plan"}
          </button>
        ) : (
          <span className="text-sm opacity-70">Please contact your school administrator.</span>
        )}
      </div>
    </Modal>
  );
}
