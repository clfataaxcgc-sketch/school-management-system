import ApiError from "../utils/ApiError.js";

// CSRF defence for cookie-based sessions.
//
// The login cookie is SameSite=None in production (the React app and the API are on different
// sites), and the API also parses form-encoded bodies. A malicious website could therefore make a
// logged-in user's browser POST a form to the API WITHOUT a CORS preflight, with the cookie attached.
//
// Browsers always send an Origin header on cross-site POST/PUT/PATCH/DELETE. So: when a state-changing
// request carries an Origin that is not our own frontend, it is refused. Requests with NO Origin
// (curl, server-to-server such as the payment webhook, same-origin tools) are not browser CSRF and pass.
const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

const normalise = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

export const isAllowedOrigin = ({ method, origin, allowedOrigins }) => {
  if (SAFE_METHODS.includes(method)) return true;
  if (!origin) return true;
  const o = normalise(origin);
  return !!o && allowedOrigins.includes(o);
};

export const originGuard = (allowed) => {
  const allowedOrigins = allowed.map(normalise).filter(Boolean);
  return (req, res, next) => {
    if (isAllowedOrigin({ method: req.method, origin: req.get("origin"), allowedOrigins })) return next();
    return next(new ApiError(403, "Cross-site request blocked", [], { code: "BAD_ORIGIN" }));
  };
};
