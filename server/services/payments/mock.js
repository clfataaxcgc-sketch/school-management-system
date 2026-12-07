// DEVELOPMENT / TEST ONLY provider. It never contacts anyone and charges no one. It must never run
// in production (services/payments/index.js refuses to start it there).
// Behaviour is chosen by the LAST FOUR digits of the payer number:
//   0000 -> the payer rejected the payment   9999 -> still pending   anything else -> approved
let counter = 0;
export const createMockProvider = () => ({
  name: "mock",
  isConfigured: () => true,
  timeoutMs: 5000,
  purchase: async ({ payerAccount }) => {
    const tail = String(payerAccount).slice(-4);
    counter += 1;
    if (tail === "0000") return { outcome: "failed", code: "5206", message: "Payer rejected the payment (mock)" };
    if (tail === "9999") return { outcome: "pending", code: "2001", message: "Awaiting approval (mock)" };
    return { outcome: "paid", code: "2001", message: "Approved (mock)", providerTransactionId: `MOCK-${Date.now()}-${counter}` };
  },
});
