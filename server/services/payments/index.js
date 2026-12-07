import ApiError from "../../utils/ApiError.js";
import { createWaafiPayProvider } from "./waafipay.js";
import { createMockProvider } from "./mock.js";

// Chooses the payment provider from PAYMENT_PROVIDER ("waafipay" | "mock"). Credentials stay in the
// environment. Anything else (including the legacy "manual") means online payment is not available.
export const getPaymentProvider = () => {
  const name = String(process.env.PAYMENT_PROVIDER || "").toLowerCase();
  if (name === "mock") {
    if (process.env.NODE_ENV === "production") {
      throw new ApiError(503, "The mock payment provider cannot be used in production");
    }
    return createMockProvider();
  }
  if (name === "waafipay") {
    const provider = createWaafiPayProvider();
    if (!provider.isConfigured()) throw new ApiError(503, "Online payment is not configured on this server");
    return provider;
  }
  throw new ApiError(503, "Online payment is not configured on this server");
};
