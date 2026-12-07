import jwt from "jsonwebtoken";
import { isCookieOnly } from "./sessionRules.js";

// Creates a signed JWT carrying the user id, role and schoolId.
// NOTE: the protect middleware does not trust these values on their own -
// it loads the user from the database and compares them.
const generateToken = (id, role, schoolId, tokenVersion = 0) => {
  return jwt.sign({ id, role, schoolId, tv: tokenVersion }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || "7d",
  });
};

// Attaches the JWT as an httpOnly cookie AND returns it in the JSON body,
// so the frontend can work with either cookie-based or bearer-token auth.
const sendTokenResponse = (user, statusCode, res) => {
  const token = generateToken(user._id, user.role, user.schoolId, user.tokenVersion || 0);

  const cookieExpireDays = Number(process.env.JWT_COOKIE_EXPIRE) || 7;
  const cookieOptions = {
    expires: new Date(Date.now() + cookieExpireDays * 24 * 60 * 60 * 1000),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  };

  // AUTH_COOKIE_ONLY=true: the token exists only in the httpOnly cookie (JavaScript, and therefore
  // XSS, can never read it). Default false so existing clients that store the JSON token keep working.
  const body = { success: true, user: user.toSafeObject() };
  if (!isCookieOnly()) body.token = token;

  res.status(statusCode).cookie("token", token, cookieOptions).json(body);
};

export { generateToken, sendTokenResponse };
