// Party e2e helpers: pages that load Firebase + QR from node_modules and talk to the emulator.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { serve, mockItunes, root } from "../e2e/helpers.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

export const TRACKS = [
  { trackId: 11, trackName: "Toxic", artistName: "Britney Spears" },
  { trackId: 12, trackName: "Hey Jude", artistName: "The Beatles" },
  { trackId: 13, trackName: "September", artistName: "Earth, Wind & Fire" }
];
const config = `window.NEEDLE_CONFIG = { spotifyClientId: "", songsPerGame: 10, country: "US",
  firebase: { apiKey: "demo-key", authDomain: "demo-needle-drop.firebaseapp.com", projectId: "demo-needle-drop", databaseURL: "http://127.0.0.1:9000?ns=demo-needle-drop-default-rtdb" },
  firebaseEmulator: { db: "http://127.0.0.1:9000", auth: "http://127.0.0.1:9099" } };`;

export async function setup() {
  const srv = await serve({ "/config.js": config });
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const errors = [];
  async function page() {   // each page gets its own context = its own anonymous sign-in
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    await mockItunes(p, srv.url, TRACKS);
    await p.route(/www\.gstatic\.com\/firebasejs\/[\d.]+\/(.+\.js)/, r => {
      const f = path.join(root, "node_modules/firebase", r.request().url().split("/").pop());
      r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(f) });
    });
    await p.route(/cdn\.jsdelivr\.net\/npm\/qrcode-generator@1\.4\.4\/qrcode\.js/, r =>
      r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(root, "node_modules/qrcode-generator/qrcode.js")) }));
    return p;
  }
  return { url: srv.url, page, errors, close: async () => { await browser.close(); srv.close(); } };
}

// Host: paste songs, pick a count, land in the lobby. Returns the room code.
export async function hostToLobby(p, url, count = 10) {
  await p.goto(url);
  await p.click("#party");
  await p.click("#paste");
  await p.fill("#pname", "Road trip");
  await p.fill("#plist", TRACKS.map(t => `${t.trackName} - ${t.artistName}`).join("\n"));
  await p.click("#go");
  await p.click(`[data-count="${count}"]`);
  await p.waitForSelector("#roomcode", { timeout: 15000 });
  return (await p.textContent("#roomcode")).trim();
}
