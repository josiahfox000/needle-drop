import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { serve, mockItunes } from "./helpers.mjs";

const TR = [1, 2, 3, 4, 5, 6].map(i => ({ trackId: i, trackName: "Tune" + "abcdef"[i - 1], artistName: "X" }));
const ids = link => JSON.parse(Buffer.from(link.split("#g=")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString()).i;

test("same playlist twice on one device: second game uses the songs the first didn't", async () => {
  const srv = await serve({ "/config.js": `window.NEEDLE_CONFIG = { spotifyClientId: "", songsPerGame: 3, country: "US" };` });
  const b = await chromium.launch();
  try {
    const p = await b.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await mockItunes(p, srv.url, TR);
    const make = async () => {
      await p.goto(srv.url); await p.click("#paste");
      await p.fill("#pname", "Road trip");
      await p.fill("#plist", TR.map(t => t.trackName).join("\n"));
      await p.click("#go");
      await p.waitForSelector("#link", { timeout: 20000 });
      return ids(await p.inputValue("#link"));
    };
    const a = await make(), c = await make();
    assert.equal(a.length, 3); assert.equal(c.length, 3);
    assert.deepEqual(a.filter(x => c.includes(x)), [], `repeated: ${a} vs ${c}`);
    assert.deepEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});
