// Pure helpers for session handling (no database, no Express), shared by the HTTP
// auth middleware and the Socket.IO handshake so both follow the SAME policy.

// Minimal Cookie header parser (Socket.IO handshakes do not go through cookie-parser).
export const parseCookieHeader = (header = "") => {
  const out = {};
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name || name in out) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[name] = part.slice(i + 1).trim();
    }
  }
  return out;
};

// Where may a token come from?
//  - the httpOnly cookie (always)
//  - the Authorization: Bearer header, unless AUTH_COOKIE_ONLY=true
export const extractToken = ({ cookies = {}, authorization, cookieOnly = false }) => {
  if (cookies.token && cookies.token !== "none") return cookies.token;
  if (!cookieOnly && typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    return authorization.slice(7).trim() || null;
  }
  return null;
};

export const isCookieOnly = () => String(process.env.AUTH_COOKIE_ONLY).toLowerCase() === "true";

// A token carries the user's `tokenVersion` when it was issued. Logging out (or an admin
// "sign out everywhere") increments the version in the database, which kills every older token.
// Tokens issued before this feature have no `tv`: they count as version 0.
export const tokenVersionMatches = (decoded, user) => (decoded?.tv ?? 0) === (user?.tokenVersion ?? 0);

// Browser WebSocket upgrades are NOT covered by CORS, so an attacker's page could open a socket
// using the victim's cookie. The Origin header must therefore be checked explicitly.
export const isAllowedSocketOrigin = (origin, allowedOrigins) => {
  if (!origin) return true; // non-browser clients (no cookies are involved)
  try {
    return allowedOrigins.includes(new URL(origin).origin);
  } catch {
    return false;
  }
};
