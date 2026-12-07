import api from "./api.js";

// School-side subscription endpoints + the public plans list.
const subscriptionService = {
  getPlans: () => api.get("/plans").then((res) => res.data),
  getMine: () => api.get("/subscription").then((res) => res.data),
  checkout: (body) => api.post("/subscription/checkout", body).then((res) => res.data),
  cancel: () => api.post("/subscription/cancel").then((res) => res.data),
  getPayments: (params) => api.get("/subscription/payments", { params }).then((res) => res.data),
  getHistory: () => api.get("/subscription/history").then((res) => res.data),
};

export default subscriptionService;
