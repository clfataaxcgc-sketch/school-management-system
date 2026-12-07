import api from "./api.js";

// Public registration + mandatory payment. The secret returned by start() is kept in sessionStorage
// and sent as a header; the server only ever stores its hash.
const tokenKey = (id) => `reg:${id}`;
const headers = (id) => ({ "x-registration-token": sessionStorage.getItem(tokenKey(id)) || "" });

const registrationService = {
  start: async (data) => {
    const res = await api.post("/registrations", data).then((r) => r.data);
    sessionStorage.setItem(tokenKey(res.registration.id), res.accessToken);
    return res;
  },
  hasToken: (id) => Boolean(sessionStorage.getItem(tokenKey(id))),
  get: (id) => api.get(`/registrations/${id}`, { headers: headers(id) }).then((r) => r.data.registration),
  pay: (id, payerAccount, idempotencyKey) =>
    api.post(`/registrations/${id}/pay`, { payerAccount }, { headers: { ...headers(id), "Idempotency-Key": idempotencyKey } }).then((r) => r.data.registration),
  resendCredentials: (id) => api.post(`/registrations/${id}/resend-credentials`, {}, { headers: headers(id) }).then((r) => r.data),
};

export default registrationService;
