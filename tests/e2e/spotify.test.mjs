import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { serve } from "./helpers.mjs";

// Picking a Spotify playlist must hand its songs on to the next screen.
test("spotify: picking a playlist reaches the song search", async () => {
  const srv = await serve();
  const b = await chromium.launch();
  try {
    const p = await b.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.route("https://api.spotify.com/**", r => {
      const u = r.request().url(), json = d => r.fulfill({ contentType: "application/json", body: JSON.stringify(d) });
      if (u.endsWith("/v1/me")) return json({ id: "me" });
      if (u.includes("/me/playlists")) return json({ items: [{ id: "pl1", name: "Road Trip", owner: { id: "me" }, images: [] }], next: null });
      const tr = (n, a) => ({ track: { name: n, artists: [{ name: a }], is_local: false, type: "track" }, item: { name: n, artists: [{ name: a }], type: "track" } });
      return json({ items: [tr("Toxic", "Britney Spears"), tr("Hey Jude", "The Beatles"), tr("September", "Earth, Wind & Fire")], next: null });
    });
    await p.route("https://itunes.apple.com/**", r => r.abort());
    await p.addInitScript(() => localStorage.setItem("nd_token", JSON.stringify({ t: "x", exp: Date.now() + 3600e3 })));
    await p.goto(srv.url);
    await p.click("#sp");
    await p.click(".pl");
    await p.waitForFunction(() => !/Reading songs/.test(document.body.innerText), null, { timeout: 5000 });
    const text = await p.textContent("body");
    assert.doesNotMatch(text, /Couldn't read that playlist/);
    assert.deepEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});
