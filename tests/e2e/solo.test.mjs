import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { serve, mockItunes, gameCode } from "./helpers.mjs";

test("solo game: wrong then right, then give up, scores 80", async () => {
  const srv = await serve();
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const p = await b.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await mockItunes(p, srv.url, [{ trackId: 1, trackName: "Song A", artistName: "X" }, { trackId: 2, trackName: "Song B", artistName: "Y" }]);
    await p.goto(srv.url + "#g=" + gameCode({ n: "T", i: [1, 2] }));
    await p.click("#start");
    await p.fill("#g", "nope"); await p.click(".go");
    await p.fill("#g", "song a"); await p.click(".go");
    assert.equal((await p.textContent(".verdict")).trim(), "+80 points");
    await p.click("#next");
    for (let i = 0; i < 6; i++) await p.click("#skip");
    await p.click("#next");
    await p.waitForFunction(() => document.getElementById("count")?.textContent === "80", null, { timeout: 5000 });
    assert.deepEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});
