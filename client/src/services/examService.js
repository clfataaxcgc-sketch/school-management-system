import api from "./api.js";

const examService = {
  list: (params = {}) => api.get("/exams", { params }).then((res) => res.data),
  get: (id) => api.get(`/exams/${id}`).then((res) => res.data),
  create: (data) => api.post("/exams", data).then((res) => res.data),
  update: (id, data) => api.put(`/exams/${id}`, data).then((res) => res.data),
  remove: (id) => api.delete(`/exams/${id}`).then((res) => res.data),
  publish: (id) => api.post(`/exams/${id}/publish`).then((res) => res.data),
  unpublish: (id) => api.post(`/exams/${id}/unpublish`).then((res) => res.data),
  publishResults: (id, force = false) => api.post(`/exams/${id}/results/publish`, { force }).then((res) => res.data),
  unpublishResults: (id) => api.post(`/exams/${id}/results/unpublish`).then((res) => res.data),
  schedule: (params = {}) => api.get("/exams/schedule", { params }).then((res) => res.data),
  addPaper: (id, data) => api.post(`/exams/${id}/papers`, data).then((res) => res.data),
  updatePaper: (id, paperId, data) => api.put(`/exams/${id}/papers/${paperId}`, data).then((res) => res.data),
  removePaper: (id, paperId) => api.delete(`/exams/${id}/papers/${paperId}`).then((res) => res.data),
  getPaperResults: (id, paperId) => api.get(`/exams/${id}/papers/${paperId}/results`).then((res) => res.data),
  saveResults: (id, paperId, results) => api.put(`/exams/${id}/papers/${paperId}/results`, { results }).then((res) => res.data),
  classReport: (id) => api.get(`/exams/${id}/report`).then((res) => res.data),
  myReport: (id) => api.get(`/exams/${id}/my-report`).then((res) => res.data),
  studentReport: (id, studentId) => api.get(`/exams/${id}/students/${studentId}/report`).then((res) => res.data),
};

export default examService;
