// Honest test report:  npm run test:report
// Node's own summary counts a skipped *suite* as neither a test nor a skip, which hides the fact
// that the MongoDB integration suites did not run. This script runs the unit tests, then (when
// TEST_MONGO_URI is set) every integration suite ONE AT A TIME (they share and drop the same test
// database, and each starts the API on a port), and prints the real picture.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const all = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".test.js")).map((f) => `tests/${f}`);
const integration = all.filter((f) => f.endsWith(".integration.test.js"));
const unit = all.filter((f) => !integration.includes(f));
const dbEnabled = !!process.env.TEST_MONGO_URI;

const total = { tests: 0, pass: 0, fail: 0, skipped: [], failed: [] };
const runTap = (files, extraEnv = {}) => {
  const res = spawnSync(process.execPath, ["--test", "--test-force-exit", "--test-concurrency=1", "--test-reporter=tap", ...files], {
    encoding: "utf8", env: { ...process.env, ...extraEnv },
  });
  const out = res.stdout + res.stderr;
  const num = (label) => Number((out.match(new RegExp(`^# ${label} (\\d+)`, "m")) || [])[1] || 0);
  total.tests += num("tests"); total.pass += num("pass"); total.fail += num("fail");
  total.skipped.push(...[...out.matchAll(/^ok \d+ - (.+?) # SKIP (.*)$/gm)].map((m) => ({ name: m[1], reason: m[2] })));
  total.failed.push(...[...out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]));
  if (res.status !== 0 && num("fail") === 0) total.failed.push(`${files.join(", ")} (process exited with status ${res.status})`);
};

runTap(unit);
integration.forEach((file, i) => runTap([file], { PORT: String(5100 + i), JWT_SECRET: process.env.JWT_SECRET || "test-secret" }));

console.log("\n==== TEST REPORT ====");
console.log(`Tests executed : ${total.tests}`);
console.log(`Passed         : ${total.pass}`);
console.log(`Failed         : ${total.fail}`);
console.log(`Skipped suites : ${total.skipped.length}${total.skipped.length ? " (their tests did NOT run and are not counted above)" : ""}`);
total.skipped.forEach((s) => console.log(`   - ${s.name}: ${s.reason}`));
if (total.failed.length) { console.log("Failures:"); total.failed.forEach((f) => console.log("   - " + f)); }
console.log(dbEnabled ? "MongoDB integration: ENABLED" : "MongoDB integration: DISABLED (set TEST_MONGO_URI; see TESTING_GUIDE.md)");
process.exit(total.fail === 0 && total.failed.length === 0 && total.skipped.length === 0 ? 0 : 1);
