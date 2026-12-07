// npm run test:integration - runs ONLY the MongoDB integration suites and refuses to
// "pass" without a database, so nothing can be skipped silently.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const uri = process.env.TEST_MONGO_URI;
if (!uri) {
  console.error("TEST_MONGO_URI is not set. Example:\n  TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=test-secret npm run test:integration");
  process.exit(1);
}
if (/prod/i.test(uri)) {
  console.error("Refusing to run: TEST_MONGO_URI looks like a production database. The tests DROP the database they connect to.");
  process.exit(1);
}
const files = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".integration.test.js")).map((f) => `tests/${f}`);
// one process per file: every file starts its own server on PORT, so give each a distinct port
let status = 0;
files.forEach((file, i) => {
  console.log(`\n--- ${file}`);
  const res = spawnSync(process.execPath, ["--test", "--test-force-exit", file], { stdio: "inherit", env: { ...process.env, PORT: String(5100 + i), JWT_SECRET: process.env.JWT_SECRET || "test-secret" } });
  if (res.status !== 0) status = 1;
});
process.exit(status);
