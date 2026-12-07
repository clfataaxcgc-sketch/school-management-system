import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import subscriptionService from "../services/subscriptionService.js";

// Holds the school's subscription as reported by the SERVER. It is only used to
// decide what to show (hide / lock / upgrade prompts) - the server enforces every
// rule again on each request, so editing this state in the browser gains nothing.
const SubscriptionContext = createContext(null);

export function SubscriptionProvider({ children }) {
  const { isAuthenticated, role } = useAuth();
  const isSchoolUser = isAuthenticated && role && role !== "platform_owner";
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSchoolUser) {
      setData(null);
      return null;
    }
    setLoading(true);
    try {
      const res = await subscriptionService.getMine();
      setData(res);
      return res;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [isSchoolUser]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo(() => {
    const features = new Set(data?.plan?.features || []);
    const hasAccess = !!data?.access?.hasAccess;
    return {
      loading,
      loaded: !!data,
      subscription: data?.subscription || null,
      plan: data?.plan || null,
      usage: data?.usage || null,
      access: data?.access || null,
      featureCatalog: data?.featureCatalog || [],
      paymentsConfigured: !!data?.paymentsConfigured,
      scheduledPlan: data?.scheduledPlan || null,
      hasAccess,
      // Until the subscription has loaded nothing is hidden (avoids a flash of locked menus).
      hasFeature: (key) => !data || (hasAccess && features.has(key)),
      refresh,
    };
  }, [data, loading, refresh]);

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export const useSubscription = () => {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error("useSubscription must be used inside SubscriptionProvider");
  return ctx;
};
