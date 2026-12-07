import api from "./api.js";

const timetableService = {
  list: () => api.get("/timetables").then((res) => res.data),
  get: (id, params = {}) => api.get(`/timetables/${id}`, { params }).then((res) => res.data),
  create: (data) => api.post("/timetables", data).then((res) => res.data),
  update: (id, data) => api.put(`/timetables/${id}`, data).then((res) => res.data),
  publish: (id) => api.post(`/timetables/${id}/publish`).then((res) => res.data),
  unpublish: (id) => api.post(`/timetables/${id}/unpublish`).then((res) => res.data),
  remove: (id) => api.delete(`/timetables/${id}`).then((res) => res.data),
  addEntry: (id, data) => api.post(`/timetables/${id}/entries`, data).then((res) => res.data),
  updateEntry: (id, entryId, data) => api.put(`/timetables/${id}/entries/${entryId}`, data).then((res) => res.data),
  removeEntry: (id, entryId) => api.delete(`/timetables/${id}/entries/${entryId}`).then((res) => res.data),
};

export default timetableService;
