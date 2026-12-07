import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { getSeedProblems, hostOf } from "../seed/guard.js";

describe("seed safety guard", () => {
  test("never runs in production", () => {
    assert.ok(getSeedProblems({ nodeEnv: "production", mongoUri: "mongodb://localhost:27017/x" }).some((p) => /production/.test(p)));
    assert.ok(getSeedProblems({ nodeEnv: "production", mongoUri: "mongodb://localhost:27017/x", allowRemote: true }).length > 0);
  });
  test("local databases are allowed in development", () => {
    for (const uri of ["mongodb://localhost:27017/s", "mongodb://127.0.0.1/s", "mongodb://mongo:27017/s", "mongodb://user:pw@localhost:27017/s?authSource=admin"]) {
      assert.deepEqual(getSeedProblems({ nodeEnv: "development", mongoUri: uri }), [], uri);
    }
  });
  test("a remote database is refused unless explicitly allowed", () => {
    const uri = "mongodb+srv://u:p@cluster0.example.mongodb.net/prod";
    assert.equal(hostOf(uri), "cluster0.example.mongodb.net");
    assert.ok(getSeedProblems({ nodeEnv: "development", mongoUri: uri }).length > 0);
    assert.deepEqual(getSeedProblems({ nodeEnv: "development", mongoUri: uri, allowRemote: true }), []);
  });
  test("a missing MONGO_URI is refused", () => {
    assert.ok(getSeedProblems({ nodeEnv: "development", mongoUri: "" }).length > 0);
  });
});

describe("seed commands exist in package.json", () => {
  test("seed, seed:plans, seed:schools, seed:demo, seed:clear all point to real files", async () => {
    const fs = await import("node:fs");
    const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    for (const name of ["seed", "seed:plans", "seed:schools", "seed:demo", "seed:clear"]) {
      const target = pkg.scripts[name]?.match(/node (\S+)/)?.[1];
      assert.ok(target, `${name} missing`);
      assert.ok(fs.existsSync(new URL(`../${target}`, import.meta.url)), `${name} -> ${target} does not exist`);
    }
  });
});
