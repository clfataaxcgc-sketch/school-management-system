import fs from "node:fs/promises";
import path from "node:path";
import ApiError from "../utils/ApiError.js";
import { verifySignature } from "../utils/fileSignature.js";
import { scanFile, scannerConfig } from "../utils/clamav.js";

// Everything that happens AFTER multer has written the files to disk and BEFORE the API
// tells the client they were accepted. If anything fails, every file of the request is deleted.

export const wouldExceedQuota = (usedBytes, addingBytes, limitBytes) => limitBytes !== null && usedBytes + addingBytes > limitBytes;

// Total size of a directory tree (the school's upload folder).
export const dirSize = async (dir) => {
  let total = 0;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT") return 0;
    throw err;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await dirSize(full);
    else if (entry.isFile()) total += (await fs.stat(full)).size;
  }
  return total;
};

export const getStorageLimitBytes = (plan) => {
  const mb = plan?.limits?.maxStorageMB;
  return mb === undefined || mb === null ? null : Number(mb) * 1024 * 1024;
};

// One check at a time per school inside this process, so two parallel uploads cannot both
// read the same "used" figure. (Several API instances would each have their own lock: see DEPLOYMENT.md.)
const locks = new Map();
const withSchoolLock = (key, fn) => {
  const previous = locks.get(key) || Promise.resolve();
  const next = previous.then(fn);
  // The queue entry must never reject (a failed upload must not poison the next one, and an
  // unhandled rejection would crash the process), so it swallows errors; the caller still gets `next`.
  const tail = next.then(() => {}, () => {}).finally(() => { if (locks.get(key) === tail) locks.delete(key); });
  locks.set(key, tail);
  return next;
};

const removeAll = (files) => Promise.all((files || []).map((f) => fs.unlink(f.path).catch(() => {})));

export const verifyUploadedFiles = (req, uploadRoot) =>
  withSchoolLock(String(req.schoolId), async () => {
    const files = req.files || [];
    try {
      // 1. content must match the extension
      for (const file of files) {
        const handle = await fs.open(file.path, "r");
        const head = Buffer.alloc(8192);
        const { bytesRead } = await handle.read(head, 0, head.length, 0);
        await handle.close();
        const verdict = verifySignature(head.subarray(0, bytesRead), path.extname(file.originalname));
        if (!verdict.ok) throw new ApiError(415, `${file.originalname}: ${verdict.reason}`, [], { code: "UPLOAD_CONTENT_MISMATCH" });
      }

      // 2. optional antivirus (fails CLOSED when UPLOAD_SCAN_REQUIRED=true)
      const scanner = scannerConfig();
      if (scanner.enabled) {
        for (const file of files) {
          let result;
          try {
            result = await scanFile(file.path, scanner);
          } catch (err) {
            if (scanner.required) throw new ApiError(503, "The file scanner is unavailable, so uploads are temporarily disabled.", [], { code: "UPLOAD_SCANNER_UNAVAILABLE" });
            console.error("Upload scan skipped (scanner error):", err.message);
            continue;
          }
          if (!result.clean) throw new ApiError(422, `${file.originalname} was rejected by the malware scan.`, [], { code: "UPLOAD_INFECTED" });
        }
      } else if (scanner.required) {
        throw new ApiError(503, "Uploads require a malware scanner, but none is configured.", [], { code: "UPLOAD_SCANNER_UNAVAILABLE" });
      }

      // 3. per-school storage quota (plan limit, measured from the disk)
      const limit = getStorageLimitBytes(req.subscriptionContext?.plan);
      if (limit !== null) {
        const adding = files.reduce((sum, f) => sum + f.size, 0);
        const total = await dirSize(path.join(uploadRoot, String(req.schoolId)));
        const used = total - adding; // multer already wrote this request's files into the folder
        if (wouldExceedQuota(used, adding, limit)) {
          throw new ApiError(413, "Your school's storage quota is full. Delete old files or upgrade your plan.", [], {
            code: "STORAGE_QUOTA_EXCEEDED", details: { usedBytes: used, limitBytes: limit },
          });
        }
      }
    } catch (err) {
      await removeAll(files);
      throw err;
    }
  });
