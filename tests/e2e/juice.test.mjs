// Juice: note bursts, jingles, flashes, streaks (solo mode, no Firebase).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { serve, mockItunes, gameCode } from "./helpers.mjs";

const TRACKS = [
  { trackId: 1, trackName: "Song A", artistName: "X" },
  { trackId: 2, trackName: "Song B", artistName: "Y" },
  { trackId: 3, trackName: "Song C", artistName: "Z" }
];

// Opens a 3-song solo game with a spy on NDJuice.jingle. opts: { audio: false } removes Web Audio, reducedMotion: "reduce"
async function game(opts = {}) {
  const srv = await serve();
  const b = await chromium.launch({ args: opts.locked ? [] : ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext(opts.reducedMotion ? { reducedMotion: opts.reducedMotion } : {});
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  if (opts.init) await p.addInitScript(opts.init);
  if (opts.audio === false) await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await mockItunes(p, srv.url, TRACKS);
  await p.goto(srv.url + "#g=" + gameCode({ n: "T", i: TRACKS.map(t => t.trackId) }));
  await p.waitForSelector("#start");
  await p.evaluate(() => {
    window.__jingles = [];
    const j = window.NDJuice.jingle;
    window.NDJuice.jingle = (k, o) => { window.__jingles.push([k, o?.pitch ?? 1]); return j(k, o); };
  });
  await p.click("#start");
  return { p, errs, close: async () => { await b.close(); srv.close(); } };
}
const guess = async (p, t) => { await p.fill("#g", t); await p.click(".go"); };

test("juice: right answer bursts notes (gone within 2s), flashes, plays a pitched win jingle", async () => {
  const { p, errs, close } = await game();
  try {
    await guess(p, "song a");
    assert.equal((await p.textContent(".verdict")).trim(), "+100 points");
    await p.waitForSelector(".note", { state: "attached", timeout: 1000 });
    assert.ok(await p.locator(".note").count() >= 8, "a burst of notes");
    assert.ok(await p.locator(".flash").count() >= 1, "a flash");
    assert.deepEqual(await p.evaluate(() => window.__jingles), [["win", 1.5]]);
    await p.waitForFunction(() => !document.querySelector(".note"), null, { timeout: 2000 });
    await p.waitForFunction(() => document.getElementById("tally")?.textContent === "100", null, { timeout: 2000 });
    assert.deepEqual(errs, []);
  } finally { await close(); }
});

test("juice: wrong guess bonks and shakes", async () => {
  const { p, errs, close } = await game();
  try {
    await guess(p, "nope");
    assert.deepEqual(await p.evaluate(() => window.__jingles), [["bonk", 1]]);
    assert.ok(await p.locator(".field.shake").count() === 1);
    await guess(p, "song a");
    assert.equal((await p.textContent(".verdict")).trim(), "+80 points");
    assert.deepEqual(await p.evaluate(() => window.__jingles.map(j => j[0])), ["bonk", "win"]);
    assert.deepEqual(await p.evaluate(() => window.__jingles[1][1]), 1.4);
    assert.deepEqual(errs, []);
  } finally { await close(); }
});

test("juice: streak shows after two right answers in a row, resets on give-up", async () => {
  const { p, errs, close } = await game();
  try {
    await guess(p, "song a");
    assert.equal(await p.locator(".streak").count(), 0, "no streak after one");
    await p.click("#next");
    await guess(p, "song b");
    assert.match(await p.textContent(".streak"), /🔥 2 in a row/);
    await p.click("#next");
    for (let i = 0; i < 6; i++) await p.click("#skip");
    assert.equal((await p.textContent(".verdict")).trim(), "Missed it");
    assert.equal(await p.locator(".streak").count(), 0, "streak gone after give-up");
    assert.deepEqual(errs, []);
  } finally { await close(); }
});

test("juice: everything is safe without Web Audio, and the game still works", async () => {
  const { p, errs, close } = await game({ audio: false });
  try {
    const threw = await p.evaluate(() => {
      const J = window.NDJuice, out = [];
      const t = (name, f) => { try { f(); } catch (e) { out.push(name + ": " + e.message); } };
      ["win", "bonk", "fanfare", "nope"].forEach(k => t("jingle " + k, () => J.jingle(k, { pitch: 1.3 })));
      t("jingle no opts", () => J.jingle("win"));
      t("notes null", () => J.notes(null));
      t("shake null", () => J.shake(null));
      t("roll null", () => J.rollNumber(null, 0, 5));
      t("flash", () => J.flash());
      return out;
    });
    assert.deepEqual(threw, []);
    await guess(p, "song a");
    assert.equal((await p.textContent(".verdict")).trim(), "+100 points");
    assert.deepEqual(errs, []);
  } finally { await close(); }
});

test("juice: jingle with a locked AudioContext (no autoplay permission) doesn't throw", async () => {
  const srv = await serve();
  const b = await chromium.launch();   // default autoplay policy: contexts start suspended
  try {
    const p = await b.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await mockItunes(p, srv.url, TRACKS);
    await p.goto(srv.url);
    const threw = await p.evaluate(() => {
      try { ["win", "bonk", "fanfare"].forEach(k => window.NDJuice.jingle(k)); return ""; } catch (e) { return e.message; }
    });
    assert.equal(threw, "");
    await p.waitForTimeout(200);
    assert.deepEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});

test("juice: reduced motion → no flash, numbers still land", async () => {
  const { p, errs, close } = await game({ reducedMotion: "reduce" });
  try {
    await guess(p, "song a");
    await p.waitForTimeout(150);
    assert.equal(await p.locator(".flash").count(), 0);
    assert.equal(await p.textContent("#tally"), "100");
    assert.deepEqual(errs, []);
  } finally { await close(); }
});

test("juice: rollNumber counts up and lands exactly on the target", async () => {
  const { p, close } = await game();
  try {
    const mid = await p.evaluate(() => new Promise(res => {
      const s = document.createElement("span"); s.id = "rn"; document.body.append(s);
      window.NDJuice.rollNumber(s, 0, 1234, 400);
      setTimeout(() => res(s.textContent), 150);
    }));
    assert.ok(+mid > 0 && +mid < 1234, "mid-roll value " + mid);
    await p.waitForFunction(() => document.getElementById("rn").textContent === "1234", null, { timeout: 1500 });
  } finally { await close(); }
});

test("juice: after a right answer the song still starts (looping, after the jingle) and there's no chime on top", async () => {
  const { p, errs, close } = await game({ init: () => {
    window.__starts = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...a) { window.__starts.push({ loop: this.loop, wait: when - this.context.currentTime }); return start.call(this, when, ...a); };
  } });
  try {
    await p.evaluate(() => { window.__chimes = 0; const c = ND.chime; ND.chime = () => { window.__chimes++; return c(); }; });
    await guess(p, "nope");
    await guess(p, "song a");
    assert.equal((await p.textContent(".verdict")).trim(), "+80 points");
    await p.waitForFunction(() => window.__starts.some(s => s.loop), null, { timeout: 3000 });
    const song = await p.evaluate(() => window.__starts.find(s => s.loop));
    assert.ok(song.wait > 0.3, `song waits for the jingle: ${song.wait}`);
    assert.equal(await p.evaluate(() => window.__chimes), 0);
    assert.deepEqual(await p.evaluate(() => window.__jingles.map(j => j[0])), ["bonk", "win"]);
    // second right answer in a row: streak, and the song starts again
    await p.click("#next");
    await p.evaluate(() => { window.__starts = []; });
    await guess(p, "song b");
    assert.match(await p.textContent(".streak"), /2 in a row/);
    await p.waitForFunction(() => window.__starts.some(s => s.loop), null, { timeout: 3000 });
    assert.deepEqual(errs, []);
  } finally { await close(); }
});
