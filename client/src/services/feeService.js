import api from "./api.js";

// School fees (what students owe their school). Not the SaaS subscription.
const feeService = {
  structures: (params) => api.get("/fees/structures", { params }).then((r) => r.data),
  createStructure: (d) => api.post("/fees/structures", d).then((r) => r.data),
  updateStructure: (id, d) => api.put(`/fees/structures/${id}`, d).then((r) => r.data),
  deleteStructure: (id) => api.delete(`/fees/structures/${id}`).then((r) => r.data),
  generate: (id, d) => api.post(`/fees/structures/${id}/generate`, d).then((r) => r.data),
  invoices: (params) => api.get("/fees/invoices", { params }).then((r) => r.data),
  createInvoice: (d) => api.post("/fees/invoices", d).then((r) => r.data),
  invoice: (id) => api.get(`/fees/invoices/${id}`).then((r) => r.data),
  myInvoices: () => api.get("/fees/my/invoices").then((r) => r.data),
  discount: (id, d) => api.put(`/fees/invoices/${id}/discount`, d).then((r) => r.data),
  voidInvoice: (id, reason) => api.post(`/fees/invoices/${id}/void`, { reason }).then((r) => r.data),
  pay: (id, d) => api.post(`/fees/invoices/${id}/payments`, d).then((r) => r.data),
  voidPayment: (id, reason) => api.post(`/fees/payments/${id}/void`, { reason }).then((r) => r.data),
  receipt: (id) => api.get(`/fees/payments/${id}/receipt`).then((r) => r.data),
  summary: (params) => api.get("/fees/reports/summary", { params }).then((r) => r.data),
};

export default feeService;
