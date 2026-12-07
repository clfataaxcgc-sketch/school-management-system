import api from "./api.js";

const academicYearService = {
  list: () => api.get("/academic-years").then((res) => res.data),
  active: () => api.get("/academic-years/active").then((res) => res.data),
  create: (data) => api.post("/academic-years", data).then((res) => res.data),
  update: (id, data) => api.put(`/academic-years/${id}`, data).then((res) => res.data),
  activate: (id) => api.post(`/academic-years/${id}/activate`).then((res) => res.data),
  deactivate: (id) => api.post(`/academic-years/${id}/deactivate`).then((res) => res.data),
  remove: (id) => api.delete(`/academic-years/${id}`).then((res) => res.data),
};

export default academicYearService;
