import { useSubscription } from "../../context/SubscriptionContext.jsx";
import UpgradePrompt from "./UpgradePrompt.jsx";

// Convenience for the UI only: renders `children` if the plan includes the
// feature, otherwise an upgrade prompt. The API enforces the same rule.
export default function FeatureGate({ feature, label, children }) {
  const { hasFeature, loaded } = useSubscription();
  if (!loaded || hasFeature(feature)) return children;
  return (
    <div className="max-w-2xl">
      <UpgradePrompt title={`${label || "This feature"} is not available on your plan`} />
    </div>
  );
}
