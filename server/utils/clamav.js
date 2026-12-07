import net from "node:net";
import fs from "node:fs";

// Minimal clamd client (INSTREAM protocol) so uploaded files can be scanned by a ClamAV daemon
// without adding a dependency. Protocol: "zINSTREAM\0", then chunks of [4-byte big-endian length][data],
// finished by a zero-length chunk; clamd answers "stream: OK" or "stream: <signature> FOUND".
//
// Only active when CLAMAV_HOST is set. It is NOT enabled by default, and nothing in this project
// claims malware protection unless you run clamd and set it (see DEPLOYMENT.md).

export const parseClamResponse = (text) => {
  const clean = String(text).replace(/\0/g, "").trim();
  if (/\bOK$/.test(clean)) return { clean: true };
  const found = clean.match(/^stream:\s*(.+)\s+FOUND$/);
  if (found) return { clean: false, signature: found[1] };
  throw new Error(`Unexpected scanner response: ${clean || "(empty)"}`);
};

export const scanFile = (filePath, { host, port = 3310, timeoutMs = 20000 } = {}) =>
  new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    let response = "";
    const fail = (err) => { socket.destroy(); reject(err); };

    socket.setTimeout(timeoutMs, () => fail(new Error("Scanner timed out")));
    socket.on("error", fail);
    socket.on("data", (d) => { response += d.toString("utf8"); });
    socket.on("end", () => {
      try { resolve(parseClamResponse(response)); } catch (err) { reject(err); }
    });

    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      const stream = fs.createReadStream(filePath, { highWaterMark: 64 * 1024 });
      stream.on("data", (chunk) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(chunk.length, 0);
        socket.write(len);
        socket.write(chunk);
      });
      stream.on("end", () => socket.write(Buffer.alloc(4))); // zero-length chunk = end of stream
      stream.on("error", fail);
    });
  });

export const scannerConfig = () => ({
  enabled: !!process.env.CLAMAV_HOST,
  required: String(process.env.UPLOAD_SCAN_REQUIRED).toLowerCase() === "true",
  host: process.env.CLAMAV_HOST,
  port: Number(process.env.CLAMAV_PORT) || 3310,
});
