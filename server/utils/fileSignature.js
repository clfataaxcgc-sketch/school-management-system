// Checks that a file's CONTENT matches its extension (magic bytes), because the extension and the
// browser-supplied MIME type are both chosen by the uploader. Pure function, unit-tested.
//
// Limits: this proves "this really is a PDF/PNG/ZIP/..." - it does NOT prove the file is harmless
// (that is what the optional antivirus scan is for), and Office files (docx/xlsx/pptx) are only
// verified to be ZIP containers.

const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // legacy .doc/.xls/.ppt
const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];

const isZip = (b) => startsWith(b, ZIP_LOCAL) || startsWith(b, ZIP_EMPTY);

const isPlainText = (buf) => {
  if (buf.includes(0)) return false; // NUL byte: binary
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
};

const CHECKS = {
  ".pdf": (b) => startsWith(b, ascii("%PDF-")),
  ".png": (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  ".jpg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  ".jpeg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  ".gif": (b) => startsWith(b, ascii("GIF87a")) || startsWith(b, ascii("GIF89a")),
  ".zip": isZip,
  ".docx": isZip,
  ".xlsx": isZip,
  ".pptx": isZip,
  ".doc": (b) => startsWith(b, OLE),
  ".xls": (b) => startsWith(b, OLE),
  ".ppt": (b) => startsWith(b, OLE),
  ".txt": isPlainText,
};

export const SUPPORTED_EXTENSIONS = Object.keys(CHECKS);

// `head` = the first bytes of the file (8 KB is plenty). Returns { ok, reason }.
export const verifySignature = (head, extension) => {
  const ext = String(extension || "").toLowerCase();
  const check = CHECKS[ext];
  if (!check) return { ok: false, reason: `File type ${ext || "(none)"} is not allowed` };
  if (!head || head.length === 0) return { ok: false, reason: "The file is empty" };
  return check(head) ? { ok: true } : { ok: false, reason: `The content of the file does not match its ${ext} extension` };
};
