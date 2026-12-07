import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { encryptSecret, decryptSecret } from "../utils/credentialCrypto.js";
import {
  dayKey, monthKey, normalizeLimit, quotaAllows, tempPasswordExpiry, isTempPasswordExpired,
  resendAllowed, sanitizeEmailError, isEmailConfigured,
} from "../utils/emailRules.js";
import { accountCredentialsEmail, escapeHtml, roleLabel } from "../utils/emailTemplates.js";
import { generateTempPassword } from "../utils/generateCredentials.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-secret";

describe("temporary passwords", () => {
  test("strong, unique, mixed character classes", () => {
    const set = new Set();
    for (let i = 0; i < 200; i += 1) {
      const p = generateTempPassword();
      assert.ok(p.length >= 12);
      assert.match(p, /[A-Z]/); assert.match(p, /[a-z]/); assert.match(p, /\d/); assert.match(p, /[^A-Za-z0-9]/);
      assert.doesNotMatch(p, /[0OIl1]/);
      set.add(p);
    }
    assert.equal(set.size, 200);
  });
});

describe("credentialCrypto", () => {
  test("round-trips and never contains the plaintext", () => {
    const box = encryptSecret("Sup3r#Secret");
    assert.ok(!box.includes("Sup3r"));
    assert.equal(decryptSecret(box), "Sup3r#Secret");
  });
  test("same input gives a different box each time", () => {
    assert.notEqual(encryptSecret("abc12345"), encryptSecret("abc12345"));
  });
  test("tampering is detected", () => {
    const parts = encryptSecret("abc12345").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    assert.throws(() => decryptSecret(parts.join(".")));
  });
  test("a different key cannot decrypt", () => {
    const box = encryptSecret("abc12345", Buffer.alloc(32, 1));
    assert.throws(() => decryptSecret(box, Buffer.alloc(32, 2)));
  });
});

describe("quota rules", () => {
  test("no limit set means unlimited (nothing is assumed)", () => {
    assert.equal(normalizeLimit(undefined), null);
    assert.equal(normalizeLimit(""), null);
    assert.equal(quotaAllows({ sent: 1_000_000, limit: null }), true);
  });
  test("limits are whole numbers >= 0", () => {
    assert.equal(normalizeLimit("40"), 40);
    assert.equal(normalizeLimit(0), 0);
    for (const bad of [-1, 1.5, "abc", NaN]) assert.throws(() => normalizeLimit(bad));
  });
  test("allows until the limit is reached", () => {
    assert.equal(quotaAllows({ sent: 9, limit: 10 }), true);
    assert.equal(quotaAllows({ sent: 10, limit: 10 }), false);
    assert.equal(quotaAllows({ sent: 0, limit: 0 }), false);
  });
  test("period keys are UTC day / month", () => {
    const d = new Date("2026-11-30T23:59:59Z");
    assert.equal(dayKey(d), "d:2026-11-30");
    assert.equal(monthKey(d), "m:2026-11");
  });
});

describe("temporary password expiry and resend", () => {
  test("expires after the configured hours", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const exp = tempPasswordExpiry(now, 72);
    assert.equal(exp.toISOString(), "2026-12-04T00:00:00.000Z");
    assert.equal(isTempPasswordExpired({ mustChangePassword: true, tempPasswordExpiresAt: exp }, now), false);
    assert.equal(isTempPasswordExpired({ mustChangePassword: true, tempPasswordExpiresAt: exp }, new Date("2026-12-04T00:00:01Z")), true);
  });
  test("a user who already changed the password is never 'expired'", () => {
    assert.equal(isTempPasswordExpired({ mustChangePassword: false, tempPasswordExpiresAt: new Date(0) }), false);
    assert.equal(isTempPasswordExpired({ mustChangePassword: true, tempPasswordExpiresAt: null }), false);
  });
  test("resend cooldown", () => {
    const now = new Date("2026-12-01T00:01:00Z");
    assert.equal(resendAllowed(new Date("2026-12-01T00:00:30Z"), now, 60), false);
    assert.equal(resendAllowed(new Date("2026-12-01T00:00:00Z"), now, 60), true);
    assert.equal(resendAllowed(null, now, 60), true);
  });
});

describe("error sanitising", () => {
  test("never leaks provider text", () => {
    const msg = sanitizeEmailError(Object.assign(new Error("535 auth failed for user bob@x.com password Hunter2"), { code: "EAUTH" }));
    assert.ok(!/bob|Hunter2/.test(msg));
    assert.ok(!/Hunter2/.test(sanitizeEmailError(new Error("boom Hunter2"))));
  });
  test("configuration check", () => {
    assert.equal(isEmailConfigured({}), false);
    assert.equal(isEmailConfigured({ EMAIL_HOST: "h", EMAIL_USER: "u", EMAIL_PASSWORD: "p" }), true);
  });
});

describe("credentials email template", () => {
  const input = {
    fullName: 'Amina <b>Ali</b>', schoolName: "Demo & Co", role: "teacher", email: "a@x.test",
    tempPassword: "Ab3$xyz<>", loginUrl: "https://app.test/login", expiresAt: new Date("2026-12-04T00:00:00Z"),
  };
  const mail = accountCredentialsEmail(input);
  test("contains everything the spec requires", () => {
    for (const needle of ["Amina", "Demo &amp; Co", "Teacher", "a@x.test", "https://app.test/login", "temporary password", "Keep your account safe"]) {
      assert.ok(mail.html.includes(needle), `html missing ${needle}`);
    }
    assert.ok(mail.text.includes("Ab3$xyz<>") && mail.text.includes("Login page: https://app.test/login"));
    assert.ok(mail.html.includes("Ab3$xyz&lt;&gt;"));
    assert.match(mail.html, /viewport/);
  });
  test("escapes HTML in user supplied values", () => {
    assert.ok(!mail.html.includes("<b>Ali</b>"));
    assert.equal(escapeHtml(`<a href="x">'`), "&lt;a href=&quot;x&quot;&gt;&#39;");
  });
  test("all four roles have a label", () => {
    for (const r of ["admin", "teacher", "student", "parent"]) assert.notEqual(roleLabel(r), "User");
  });
});
