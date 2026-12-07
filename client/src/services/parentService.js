import api from "./api.js";

const parentService = {
  list: (params = {}) => api.get("/parents", { params }).then((res) => res.data),
  get: (id) => api.get(`/parents/${id}`).then((res) => res.data),
  getMe: () => api.get("/parents/me").then((res) => res.data),
  create: (data) => api.post("/parents", data).then((res) => res.data),
  update: (id, data) => api.put(`/parents/${id}`, data).then((res) => res.data),
  updateChildren: (id, studentIds) =>
    api.put(`/parents/${id}/children`, { studentIds }).then((res) => res.data),
  remove: (id) => api.delete(`/parents/${id}`).then((res) => res.data),
};

export default parentService;
