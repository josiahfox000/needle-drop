// Shared e2e helpers: static server for the repo, fake iTunes, a silent preview file.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".wav": "audio/wav", ".webmanifest": "application/manifest+json" };

function silentWav() {   // 30s of near-silence, 8kHz mono
  const n = 8000 * 30, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(1, 44 + i * 2);
  return b;
}
const wav = silentWav();

// overrides: { "/config.js": "text..." } served instead of the file on disk
export function serve(overrides = {}) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname.startsWith("/__test/s")) { res.writeHead(200, { "Content-Type": "audio/wav", "Access-Control-Allow-Origin": "*" }); return res.end(wav); }
    if (overrides[u.pathname] != null) { res.writeHead(200, { "Content-Type": types[path.extname(u.pathname)] || "text/plain" }); return res.end(overrides[u.pathname]); }
    const f = path.join(root, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r({ url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() })));
}

// tracks: [{trackId, trackName, artistName}] — previews point at the silent wav on the test server
export async function mockItunes(page, base, tracks) {
  const full = tracks.map(t => ({ previewUrl: `${base}__test/s${t.trackId}.wav`, trackViewUrl: "#", artworkUrl100: "", ...t }));
  await page.route(/itunes\.apple\.com/, r => {
    const u = new URL(r.request().url()), cb = u.searchParams.get("callback");
    let results = full;
    if (u.pathname === "/search") {
      const term = (u.searchParams.get("term") || "").toLowerCase();
      results = full.filter(t => term.includes(t.trackName.toLowerCase()));
    } else if (u.searchParams.get("id")) {
      const ids = u.searchParams.get("id").split(",").map(Number);
      results = full.filter(t => ids.includes(t.trackId));
    }
    r.fulfill({ contentType: "application/javascript", body: `${cb}(${JSON.stringify({ results })})` });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
}

export const gameCode = o => Buffer.from(JSON.stringify(o)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
