import api from "./api.js";

// Platform owner (SaaS owner) endpoints.
const platformService = {
  getStats: () => api.get("/platform/stats").then((res) => res.data),
  getSchools: (params) => api.get("/platform/schools", { params }).then((res) => res.data),
  getSchool: (id) => api.get(`/platform/schools/${id}`).then((res) => res.data),
  setSchoolStatus: (id, status) =>
    api.patch(`/platform/schools/${id}/status`, { status }).then((res) => res.data),

  // Subscriptions, plans, payments (every change is audited by the server)
  getAnalytics: () => api.get("/platform/analytics").then((res) => res.data),
  getPlans: () => api.get("/platform/plans").then((res) => res.data),
  updatePlan: (id, body) => api.put(`/platform/plans/${id}`, body).then((res) => res.data),
  getSubscriptions: (params) => api.get("/platform/subscriptions", { params }).then((res) => res.data),
  getPayments: (params) => api.get("/platform/payments", { params }).then((res) => res.data),
  confirmPayment: (id) => api.post(`/platform/payments/${id}/confirm`).then((res) => res.data),
  rejectPayment: (id, reason) => api.post(`/platform/payments/${id}/reject`, { reason }).then((res) => res.data),
  setSchoolSubscription: (id, body) => api.post(`/platform/schools/${id}/subscription`, body).then((res) => res.data),
  // Registrations (mandatory payment) and email management
  getRegistrations: (params) => api.get("/platform/registrations", { params }).then((res) => res.data),
  retryRegistrationActivation: (id) => api.post(`/platform/registrations/${id}/retry-activation`).then((res) => res.data),
  getEmailStats: (params) => api.get("/platform/email/stats", { params }).then((res) => res.data),
  getEmailLogs: (params) => api.get("/platform/email/logs", { params }).then((res) => res.data),
  retryEmail: (id) => api.post(`/platform/email/logs/${id}/retry`).then((res) => res.data),
  getEmailQuotas: () => api.get("/platform/email/quotas").then((res) => res.data),
  updateEmailQuota: (planId, body) => api.put(`/platform/email/quotas/${planId}`, body).then((res) => res.data),
  getAuditLogs: (params) => api.get("/platform/audit-logs", { params }).then((res) => res.data),
};

export default platformService;
