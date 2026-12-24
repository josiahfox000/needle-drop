// The TV race on a stand-alone page: lanes, positions, re-sorting, pops, teardown. No Firebase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { serve } from "./helpers.mjs";

const page = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="party.css"><link rel="stylesheet" href="race.css">
</head><body><div id="c" style="width:1000px;height:420px"></div>
<script>window.__raf = 0; const raf = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = f => { window.__raf++; return raf(f); };</script>
<script src="sprites.js"></script><script src="juice.js"></script><script src="race.js"></script>
<script>window.race = NDRace.create(document.getElementById("c"), { total: 10 });</script></body></html>`;

let srv, browser;
before(async () => { srv = await serve({ "/race-test.html": page }); browser = await chromium.launch(); });
after(async () => { await browser.close(); srv.close(); });

async function open() {
  const p = await browser.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(srv.url + "race-test.html");
  return { p, errs };
}
const P = (name, score, extra = {}) => ({ name, score, online: true, look: { skin: 1, hair: 2, hairColor: 3, outfit: 1, outfitColor: 4, acc: 2, inst: 0 }, ...extra });
// rider's left edge relative to the start of the track, and each lane's top, in screen order
const riderX = (p, pid) => p.evaluate(id => {
  const lane = document.querySelector(`.lane[data-pid="${id}"]`), track = document.querySelector(".race-lanes");
  return lane.querySelector(".racer").getBoundingClientRect().left - track.getBoundingClientRect().left;
}, pid);
const order = p => p.evaluate(() => [...document.querySelectorAll(".lane")]
  .map(l => ({ pid: l.dataset.pid, y: l.getBoundingClientRect().top })).sort((a, b) => a.y - b.y).map(l => l.pid));

test("update() with 3 players creates 3 lanes with name + score tags", async () => {
  const { p, errs } = await open();
  await p.evaluate(() => race.update({ a: { name: "Ann", score: 100, online: true }, b: { name: "Bo", score: 0, online: true }, c: { name: "Cy", score: -25, online: false } }));
  assert.equal(await p.locator(".lane").count(), 3);
  assert.equal(await p.locator(".lane canvas").count() >= 3, true);
  const txt = await p.textContent("#c");
  assert.match(txt, /Ann100/); assert.match(txt, /Bo0/); assert.match(txt, /Cy-25/);
  assert.equal(await p.locator(".lane.off").count(), 1);
  assert.deepEqual(errs, []);
  await p.close();
});

test("scores of 0 and below sit at the start, no NaN anywhere", async () => {
  const { p, errs } = await open();
  await p.evaluate(P => race.update(P), { z: P("Zero", 0), n: P("Neg", -50), w: P("Weird", undefined, { look: null }), s: P("Str", "abc", { look: { inst: 99 } }) });
  await p.waitForTimeout(600);
  for (const id of ["z", "n", "w", "s"]) assert.ok(await riderX(p, id) < 30, `${id} at start`);
  assert.doesNotMatch(await p.innerHTML("#c"), /NaN|Infinity/);
  // leader at 0 too
  await p.evaluate(() => race.update({ z: { name: "Zero", score: 0 } }));
  await p.waitForTimeout(300);
  assert.doesNotMatch(await p.innerHTML("#c"), /NaN|Infinity/);
  assert.deepEqual(errs, []);
  await p.close();
});

test("a higher score rides further right", async () => {
  const { p } = await open();
  await p.evaluate(P => race.update(P), { a: P("Ann", 300), b: P("Bo", 100) });
  await p.waitForTimeout(1500);
  const a = await riderX(p, "a"), b = await riderX(p, "b");
  assert.ok(a > b + 100, `${a} > ${b}`);
  await p.close();
});

test("lanes re-sort by score within 1s after a new leader", async () => {
  const { p } = await open();
  await p.evaluate(P => race.update(P), { a: P("Ann", 100), b: P("Bo", 50), c: P("Cy", 0) });
  await p.waitForTimeout(400);
  assert.deepEqual(await order(p), ["a", "b", "c"]);
  await p.evaluate(P => race.update(P), { a: P("Ann", 100), b: P("Bo", 50), c: P("Cy", 180) });
  await p.waitForTimeout(1000);
  assert.deepEqual(await order(p), ["c", "a", "b"]);
  // text order follows the ranking too (the old score list read that way)
  assert.match(await p.textContent("#c"), /Cy180.*Ann100.*Bo50$/);
  await p.close();
});

test("boost() pops +80 and stumble() pops -25, both clean up", async () => {
  const { p, errs } = await open();
  await p.evaluate(P => race.update(P), { a: P("Ann", 80), b: P("Bo", -25) });
  await p.evaluate(() => { race.boost("a", 80); race.stumble("b", -25); race.boost("ghost", 10); race.stumble("ghost", -25); });
  assert.equal((await p.textContent(".pop.up")).trim(), "+80");
  assert.equal((await p.textContent(".pop.down")).trim(), "-25");
  await p.waitForFunction(() => !document.querySelector(".pop"), null, { timeout: 3000 });
  assert.deepEqual(errs, []);
  await p.close();
});

test("12 players: 12 lanes that don't overlap and stay inside the box", async () => {
  const { p } = await open();
  await p.evaluate(() => race.update(Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["p" + i, { name: "Player " + i, score: i * 40 }]))));
  await p.waitForTimeout(1200);
  const rects = await p.evaluate(() => [...document.querySelectorAll(".lane")].map(l => { const r = l.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
  const box = await p.evaluate(() => { const r = document.getElementById("c").getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  assert.equal(rects.length, 12);
  rects.sort((a, b) => a.top - b.top);
  for (let i = 0; i < rects.length; i++) {
    assert.ok(rects[i].top >= box.top - 1 && rects[i].bottom <= box.bottom + 1, "inside");
    if (i) assert.ok(rects[i].top >= rects[i - 1].bottom - 1, "no overlap");
  }
  const fs = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".lane .tag b")).fontSize));
  assert.ok(fs >= 12, "names stay readable: " + fs);
  await p.close();
});

test("removing a player removes the lane; finish() resolves", async () => {
  const { p } = await open();
  await p.evaluate(P => race.update(P), { a: P("Ann", 100), b: P("Bo", 50) });
  await p.evaluate(P => race.update(P), { a: P("Ann", 100) });
  assert.equal(await p.locator(".lane").count(), 1);
  const t = await p.evaluate(async () => { const t0 = performance.now(); await race.finish(); return performance.now() - t0; });
  assert.ok(t < 5000);
  await p.close();
});

test("a new race starts riders at their score position (no replay after reload)", async () => {
  const { p } = await open();
  await p.evaluate(P => { race.destroy(); window.race = NDRace.create(document.getElementById("c"), { total: 3 }); race.update(P); }, { a: P("Ann", 180) });
  await p.waitForTimeout(50);
  const x = await riderX(p, "a");
  assert.ok(x > 500, "already far along: " + x);
  await p.close();
});

test("destroy() stops the animation loop and clears the box", async () => {
  const { p, errs } = await open();
  await p.evaluate(P => race.update(P), { a: P("Ann", 100) });
  await p.waitForTimeout(200);
  const n0 = await p.evaluate(() => { race.destroy(); return window.__raf; });
  await p.waitForTimeout(400);
  const n1 = await p.evaluate(() => window.__raf);
  assert.ok(n1 - n0 <= 1, `loop stopped (${n1 - n0} frames after)`);
  await p.evaluate(() => { race.update({ a: { name: "A", score: 5 } }); race.boost("a", 5); race.stumble("a", -25); race.destroy(); });
  assert.equal(await p.locator("#c .race").count(), 0);
  assert.deepEqual(errs, []);
  await p.close();
});

test("the leader's +pop stays inside the track (not clipped off the top)", async () => {
  const { p, errs } = await open();
  await p.evaluate(() => { document.getElementById("c").style.height = 3 * 72 + 20 + "px"; });   // lanes fill the box, like on the TV
  await p.evaluate(P => race.update(P), { a: P("Ann", 100), b: P("Bo", 50), c: P("Cy", 0) });
  await p.waitForTimeout(300);
  await p.evaluate(() => race.boost("a", 100));
  // walk the pop's animation and find the highest it ever goes
  const top = await p.evaluate(() => {
    const pop = document.querySelector(".pop.up"), a = pop.getAnimations()[0], box = document.querySelector(".race").getBoundingClientRect();
    a.pause(); let min = Infinity;
    for (let t = 0; t <= a.effect.getComputedTiming().duration * 0.75; t += 30) { a.currentTime = t; min = Math.min(min, pop.getBoundingClientRect().top - box.top); }
    return min;
  });
  assert.ok(top >= 0, `pop rises ${-top}px above the track`);
  assert.deepEqual(errs, []);
  await p.close();
});
