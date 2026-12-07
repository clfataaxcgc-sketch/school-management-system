import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isAllowedOrigin } from "../middleware/originGuard.js";

const allowedOrigins = ["https://school.example.com"];

describe("CSRF origin guard", () => {
  test("reading (GET/HEAD/OPTIONS) is never blocked", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) assert.equal(isAllowedOrigin({ method, origin: "https://evil.test", allowedOrigins }), true);
  });
  test("a state-changing request from another site is blocked", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal(isAllowedOrigin({ method, origin: "https://evil.test", allowedOrigins }), false);
    assert.equal(isAllowedOrigin({ method: "POST", origin: "https://school.example.com.evil.test", allowedOrigins }), false);
    assert.equal(isAllowedOrigin({ method: "POST", origin: "null", allowedOrigins }), false); // sandboxed iframes / file:// pages
  });
  test("our own frontend is allowed, with or without a trailing slash or path", () => {
    assert.equal(isAllowedOrigin({ method: "POST", origin: "https://school.example.com", allowedOrigins }), true);
    assert.equal(isAllowedOrigin({ method: "POST", origin: "https://school.example.com/", allowedOrigins }), true);
  });
  test("requests without an Origin header (curl, server-to-server webhooks) are not browser CSRF", () => {
    assert.equal(isAllowedOrigin({ method: "POST", origin: undefined, allowedOrigins }), true);
  });
});

describe("origin guard wiring", () => {
  test("is mounted on /api before the routes", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
    const guardAt = src.indexOf('app.use("/api", originGuard([CLIENT_URL]))');
    const routesAt = src.indexOf('app.use("/api", routes)');
    assert.ok(guardAt > -1 && routesAt > guardAt);
  });
});
