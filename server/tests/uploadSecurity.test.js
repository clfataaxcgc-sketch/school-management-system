import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { verifySignature } from "../utils/fileSignature.js";
import { parseClamResponse, scanFile } from "../utils/clamav.js";
import { verifyUploadedFiles, wouldExceedQuota, dirSize, getStorageLimitBytes } from "../services/uploadSecurity.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = Buffer.from("%PDF-1.7\n1 0 obj");
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
const EXE = Buffer.from("MZ\x90\x00\x03", "latin1");

describe("file signatures", () => {
  test("content must match the extension", () => {
    assert.equal(verifySignature(PNG, ".png").ok, true);
    assert.equal(verifySignature(PDF, ".pdf").ok, true);
    assert.equal(verifySignature(ZIP, ".zip").ok, true);
    assert.equal(verifySignature(ZIP, ".docx").ok, true);
    assert.equal(verifySignature(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), ".doc").ok, true);
    assert.equal(verifySignature(Buffer.from("hello world é"), ".txt").ok, true);
  });
  test("an executable renamed to .pdf/.png/.txt is refused", () => {
    for (const ext of [".pdf", ".png", ".jpg", ".zip", ".txt", ".docx"]) assert.equal(verifySignature(EXE, ext).ok, false, ext);
    assert.equal(verifySignature(Buffer.from([0, 1, 2, 3]), ".txt").ok, false); // NUL bytes: binary
  });
  test("html/svg/exe extensions and empty files are refused", () => {
    for (const ext of [".html", ".svg", ".exe", ".js", ""]) assert.equal(verifySignature(Buffer.from("<html>"), ext).ok, false, ext);
    assert.equal(verifySignature(Buffer.alloc(0), ".pdf").ok, false);
  });
  test("extension case does not matter", () => assert.equal(verifySignature(PNG, ".PNG").ok, true));
});

describe("clamd protocol", () => {
  test("response parsing", () => {
    assert.deepEqual(parseClamResponse("stream: OK\0"), { clean: true });
    assert.deepEqual(parseClamResponse("stream: Eicar-Test-Signature FOUND\0"), { clean: false, signature: "Eicar-Test-Signature" });
    assert.throws(() => parseClamResponse("INSTREAM size limit exceeded. ERROR"));
  });
});

describe("upload verification pipeline (with a fake clamd)", () => {
  let dir, server, port;
  const scannerEnv = ["CLAMAV_HOST", "CLAMAV_PORT", "UPLOAD_SCAN_REQUIRED"];

  before(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "upl-"));
    // Fake clamd: parses the real INSTREAM framing and flags content containing "EICAR".
    server = net.createServer((socket) => {
      let buf = Buffer.alloc(0);
      let started = false;
      let payload = Buffer.alloc(0);
      socket.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        if (!started) {
          const i = buf.indexOf(0);
          if (i < 0) return;
          assert.equal(buf.subarray(0, i).toString(), "zINSTREAM");
          buf = buf.subarray(i + 1);
          started = true;
        }
        while (buf.length >= 4) {
          const len = buf.readUInt32BE(0);
          if (len === 0) {
            socket.end(payload.includes("EICAR") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
            return;
          }
          if (buf.length < 4 + len) return;
          payload = Buffer.concat([payload, buf.subarray(4, 4 + len)]);
          buf = buf.subarray(4 + len);
        }
      });
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    port = server.address().port;
  });
  after(async () => {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
    scannerEnv.forEach((k) => delete process.env[k]);
  });

  const makeReq = async (name, content, original, schoolId = "s1", plan) => {
    const folder = path.join(dir, schoolId, "assignments");
    await fs.mkdir(folder, { recursive: true });
    const p = path.join(folder, name);
    await fs.writeFile(p, content);
    return { schoolId, files: [{ path: p, originalname: original, size: content.length }], subscriptionContext: { plan } };
  };
  const exists = (p) => fs.access(p).then(() => true, () => false);

  test("scanFile talks real INSTREAM framing", async () => {
    const f = path.join(dir, "clean.bin");
    await fs.writeFile(f, "just a file");
    assert.deepEqual(await scanFile(f, { host: "127.0.0.1", port }), { clean: true });
    await fs.writeFile(f, "xxEICARxx");
    assert.equal((await scanFile(f, { host: "127.0.0.1", port })).clean, false);
  });

  test("a valid file passes and stays on disk", async () => {
    const req = await makeReq("a.pdf", PDF, "homework.pdf");
    await verifyUploadedFiles(req, dir);
    assert.equal(await exists(req.files[0].path), true);
  });

  test("a file whose content does not match its extension is rejected (415) and deleted", async () => {
    const req = await makeReq("b.png", EXE, "photo.png");
    await assert.rejects(() => verifyUploadedFiles(req, dir), (e) => e.statusCode === 415 && e.code === "UPLOAD_CONTENT_MISMATCH");
    assert.equal(await exists(req.files[0].path), false);
  });

  test("an infected file is rejected (422) and deleted when the scanner is configured", async () => {
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = String(port);
    const req = await makeReq("c.txt", Buffer.from("EICAR test"), "notes.txt");
    await assert.rejects(() => verifyUploadedFiles(req, dir), (e) => e.statusCode === 422 && e.code === "UPLOAD_INFECTED");
    assert.equal(await exists(req.files[0].path), false);
    const ok = await makeReq("d.txt", Buffer.from("clean text"), "ok.txt");
    await verifyUploadedFiles(ok, dir);
    assert.equal(await exists(ok.files[0].path), true);
  });

  test("scanner required but unreachable: uploads fail closed (503); optional scanner: upload continues", async () => {
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = "1"; // nothing listens here
    process.env.UPLOAD_SCAN_REQUIRED = "true";
    const req = await makeReq("e.txt", Buffer.from("text"), "e.txt");
    await assert.rejects(() => verifyUploadedFiles(req, dir), (e) => e.statusCode === 503);
    assert.equal(await exists(req.files[0].path), false);
    process.env.UPLOAD_SCAN_REQUIRED = "false";
    const req2 = await makeReq("f.txt", Buffer.from("text"), "f.txt");
    await verifyUploadedFiles(req2, dir);
    assert.equal(await exists(req2.files[0].path), true);
    scannerEnv.forEach((k) => delete process.env[k]);
    process.env.UPLOAD_SCAN_REQUIRED = "true"; // required but not configured at all
    await assert.rejects(() => verifyUploadedFiles(await_req(req2), dir), (e) => e.statusCode === 503);
    delete process.env.UPLOAD_SCAN_REQUIRED;
  });

  test("storage quota: the request that would exceed the plan limit is rejected (413) and deleted; others unaffected", async () => {
    const plan = { limits: { maxStorageMB: 1 } };
    const big = Buffer.concat([PDF, Buffer.alloc(700 * 1024)]);
    const first = await makeReq("g.pdf", big, "g.pdf", "quota-school", plan);
    await verifyUploadedFiles(first, dir); // 700 KB of 1 MB
    const second = await makeReq("h.pdf", big, "h.pdf", "quota-school", plan);
    await assert.rejects(() => verifyUploadedFiles(second, dir), (e) => e.statusCode === 413 && e.code === "STORAGE_QUOTA_EXCEEDED");
    assert.equal(await exists(second.files[0].path), false);
    assert.equal(await exists(first.files[0].path), true);
    const other = await makeReq("i.pdf", big, "i.pdf", "other-school", plan); // another school has its own quota
    await verifyUploadedFiles(other, dir);
  });

  test("unlimited plans have no quota; helper maths", async () => {
    assert.equal(getStorageLimitBytes({ limits: { maxStorageMB: null } }), null);
    assert.equal(getStorageLimitBytes({ limits: {} }), null);
    assert.equal(getStorageLimitBytes({ limits: { maxStorageMB: 2 } }), 2 * 1024 * 1024);
    assert.equal(wouldExceedQuota(10, 5, 14), true);
    assert.equal(wouldExceedQuota(10, 4, 14), false);
    assert.equal(wouldExceedQuota(1e12, 1e12, null), false);
    assert.ok((await dirSize(dir)) > 0);
    assert.equal(await dirSize(path.join(dir, "does-not-exist")), 0);
  });
});

// helper: a request whose file still exists is not needed for the "required but not configured" case
function await_req(req) { return req; }
