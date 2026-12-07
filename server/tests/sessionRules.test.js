import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseCookieHeader, extractToken, tokenVersionMatches, isAllowedSocketOrigin } from "../utils/sessionRules.js";

describe("session rules", () => {
  test("cookie header parsing", () => {
    assert.deepEqual(parseCookieHeader("a=1; token=abc.def; x=%20y"), { a: "1", token: "abc.def", x: " y" });
    assert.deepEqual(parseCookieHeader(""), {});
    assert.deepEqual(parseCookieHeader(undefined), {});
    assert.equal(parseCookieHeader("token=first; token=second").token, "first");
  });

  test("token sources: cookie always, bearer only when cookie-only mode is off", () => {
    assert.equal(extractToken({ cookies: { token: "c" }, authorization: "Bearer b" }), "c");
    assert.equal(extractToken({ cookies: {}, authorization: "Bearer b" }), "b");
    assert.equal(extractToken({ cookies: {}, authorization: "Bearer b", cookieOnly: true }), null);
    assert.equal(extractToken({ cookies: { token: "c" }, cookieOnly: true }), "c");
    assert.equal(extractToken({ cookies: { token: "none" } }), null); // cleared cookie
    assert.equal(extractToken({ cookies: {}, authorization: "Basic xyz" }), null);
  });

  test("a token is only valid for the user's current tokenVersion", () => {
    assert.equal(tokenVersionMatches({ tv: 2 }, { tokenVersion: 2 }), true);
    assert.equal(tokenVersionMatches({ tv: 1 }, { tokenVersion: 2 }), false); // logged out since
    assert.equal(tokenVersionMatches({}, { tokenVersion: 0 }), true); // token from before this feature
    assert.equal(tokenVersionMatches({}, {}), true);
    assert.equal(tokenVersionMatches({}, { tokenVersion: 1 }), false);
  });

  test("websocket origin check", () => {
    const allowed = ["https://school.example.com"];
    assert.equal(isAllowedSocketOrigin("https://school.example.com", allowed), true);
    assert.equal(isAllowedSocketOrigin("https://evil.test", allowed), false);
    assert.equal(isAllowedSocketOrigin("null", allowed), false);
    assert.equal(isAllowedSocketOrigin(undefined, allowed), true);
  });
});
