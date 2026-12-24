// Rider Race, all together: a TV and three phones build riders, race through a party, land on the podium.
// Set QA_SHOTS=/some/dir to also save screenshots of each moment.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setup, hostToLobby, joinAs, answer } from "./party-helpers.mjs";
const { devices } = createRequire(import.meta.url)("playwright");

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };
const TV = { viewport: { width: 1280, height: 720 } }, PHONE = devices["iPhone 13"];
const SHOTS = process.env.QA_SHOTS;
const shot = (p, name) => SHOTS ? p.screenshot({ path: `${SHOTS}/qa-${name}.png` }) : null;
const guess = async (p, text) => { await p.fill("#g", text); await p.click(".go"); };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("timeout"); await new Promise(r => setTimeout(r, 100)); } };

// Every page: console errors count as failures too (race.js logs effect errors instead of throwing).
const consoleErrors = [];
async function open(opts) {
  const p = await env.page(opts);
  p.on("console", m => { if (m.type() === "error" && !/FIREBASE WARNING|favicon|Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
  return p;
}
// The TV counts race animation loops: every distinct race tick scheduled lately is one live loop.
const countLoops = () => { window.__ticks = []; const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = f => { if (/finishing/.test(String(f))) window.__ticks.push([performance.now(), f]); return raf(f); }; };
const loops = p => p.evaluate(() => new Set(window.__ticks.filter(t => performance.now() - t[0] < 400).map(t => t[1])).size);
// lanes top to bottom on screen, and each rider's x on the track
const lanes = p => p.evaluate(() => [...document.querySelectorAll("#board .lane")].map(l => ({
  name: l.querySelector(".tag b").textContent, y: l.getBoundingClientRect().top, canvas: !!l.querySelector("canvas.rider-img")?.width,
  x: l.querySelector(".racer").getBoundingClientRect().left - document.querySelector(".race-lanes").getBoundingClientRect().left
})).sort((a, b) => a.y - b.y));
const players = host => host.evaluate(async () => {
  const r = await ND.partyKit.relay(), c = location.hash.split("=")[1];
  return new Promise(res => { let got = false; const off = r.onPlayers(c, p => { if (!got) { got = true; res(p); setTimeout(() => off()); } }); });
});
const lookOf = (ps, n) => Object.values(ps).find(p => p.name === n)?.look;
// draws the rider for a look the way the phone would, to compare pixels with what's on screen
const sameRider = (p, sel, look) => p.evaluate(([sel, look]) => {
  const shown = document.querySelector(sel), ref = NDSprites.riderCanvas(NDSprites.normalizeLook(look), { scale: 6, frame: 0 });
  return shown && shown.width === ref.width && shown.toDataURL() === ref.toDataURL();
}, [sel, look]);

test("rider race: picker → race on the TV → right/wrong → podium with riders", async () => {
  const host = await open(TV);
  await host.addInitScript(countLoops);
  const code = await hostToLobby(host, env.url);
  await host.waitForFunction(() => /songs ready/.test(document.getElementById("loadmsg").textContent), null, { timeout: 30000 });
  await shot(host, "tv-lobby-empty");

  // Ana and Ben both build a rider and both grab the turntable at the same moment; Cy takes the harp.
  const ana = await open(PHONE), ben = await open(PHONE), cy = await open(PHONE);
  const tweak = async (p, clicks, inst) => {
    for (const [part, n] of clicks) for (let i = 0; i < n; i++) await p.click(`[data-part="${part}"] [data-dir="1"]`);
    await p.click(`.pk-inst[data-inst="${inst}"]`);
  };
  for (const [p, n] of [[ana, "Ana"], [ben, "Ben"]]) {
    await p.goto(`${env.url}#join=${code}`); await p.fill("#nick", n); await p.click("#joinbtn");
    await p.waitForSelector("#ready", T);
  }
  await shot(ana, "phone-picker-top");
  await tweak(ana, [["hair", 1], ["outfitColor", 2]], 9);
  await tweak(ben, [["skin", 3], ["acc", 1]], 9);
  await shot(ana, "phone-picker");
  await Promise.all([ana.click("#ready"), ben.click("#ready")]);
  await joinAs(cy, env.url, code, "Cy", { pick: p => tweak(p, [["outfit", 2]], 7) });
  for (const p of [ana, ben, cy]) await p.waitForSelector(".pad canvas.rider", T);

  // the host keeps one rider per instrument; each phone shows the instrument it ended up on
  const ps = await until(async () => { const ps = await players(host); const a = lookOf(ps, "Ana"), b = lookOf(ps, "Ben");
    return a && b && lookOf(ps, "Cy") && a.inst !== b.inst ? ps : null; });
  assert.ok([lookOf(ps, "Ana").inst, lookOf(ps, "Ben").inst].includes(9), "someone keeps the turntable");
  assert.equal(lookOf(ps, "Cy").inst, 7);
  for (const [p, n] of [[ana, "Ana"], [ben, "Ben"], [cy, "Cy"]])
    await until(async () => (await p.evaluate(() => document.getElementById("myrider")?.dataset.inst)) === String(lookOf(ps, n).inst));
  // looks are all different, and match what each picker saved (bar a moved instrument)
  assert.equal(new Set(["Ana", "Ben", "Cy"].map(n => JSON.stringify({ ...lookOf(ps, n), inst: 0 }))).size, 3);
  for (const [p, n] of [[ana, "Ana"], [ben, "Ben"], [cy, "Cy"]])
    assert.deepEqual({ ...(await p.evaluate(() => JSON.parse(localStorage.getItem("nd_look")))), inst: 0 }, { ...lookOf(ps, n), inst: 0 });

  // lobby: riders hover at the start under the chips
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane canvas").length === 3, null, T);
  await host.waitForTimeout(500);
  await shot(host, "tv-lobby");
  await shot(cy, "phone-pad");

  await host.click("#begin");
  await host.waitForSelector(".race-box.track .lane", T);
  await host.evaluate(() => { document.querySelector(".race").__qa = "same race"; });
  await ben.waitForSelector("#g:not([disabled])", T);

  // wrong guess while the leader is at 0: Ben drops to -25 and sits at the start, nothing is NaN
  await guess(ben, "Baby");
  await host.waitForFunction(() => /Ben-25/.test(document.getElementById("board").textContent), null, T);
  await host.waitForSelector(".pop.down", { state: "attached", ...T });
  await host.waitForTimeout(200);
  await shot(host, "tv-round-stumble");
  assert.doesNotMatch(await host.innerHTML("#board"), /NaN|Infinity/);

  // right guess: Ana rockets forward
  await host.evaluate(() => { window.__sounds = []; const j = NDJuice.jingle, c = ND.chime;
    NDJuice.jingle = (k, o) => { __sounds.push(k); return j(k, o); }; ND.chime = () => { __sounds.push("chime"); return c(); }; });
  await guess(ana, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Ana got it! +100", T);
  await host.waitForSelector(".pop.up", { state: "attached", ...T });
  await host.waitForTimeout(250);
  await shot(host, "tv-round-boost");
  assert.deepEqual(await host.evaluate(() => window.__sounds), ["win"], "one win jingle on the TV, no chime on top");
  await ana.waitForSelector("text=You got it", T);
  await ana.waitForSelector(".juice-burst .note", { state: "attached", ...T });
  await ana.waitForTimeout(250);
  await shot(ana, "phone-win");
  // the phone's own-win rider is the rider it built
  assert.ok(await sameRider(ana, "#myloop canvas", lookOf(await players(host), "Ana")), "win loop draws Ana's own rider");

  // TV: 3 lanes with riders, ordered by score, #board text still reads like the old list
  await host.waitForTimeout(1200);
  await shot(host, "tv-answer");
  let ls = await lanes(host);
  assert.equal(ls.length, 3);
  assert.ok(ls.every(l => l.canvas), "every lane has a rider canvas");
  assert.deepEqual(ls.map(l => l.name), ["Ana", "Cy", "Ben"]);
  assert.ok(ls[0].x > ls[1].x + 50 && ls[1].x >= ls[2].x, `Ana out front: ${ls.map(l => l.x)}`);
  assert.match(await host.textContent("#board"), /Ana100.*Cy0.*Ben-25/);
  assert.equal(await host.evaluate(() => document.querySelector(".race").__qa), "same race", "round → answer keeps the race");
  assert.equal(await loops(host), 1, "one race loop");

  // next song, skip to the end, reveal: nobody
  await host.click("#next");
  await cy.waitForSelector("#g:not([disabled])", T);
  for (let i = 0; i < 5; i++) await host.click("#skip");
  await host.click("#reveal");
  await host.waitForSelector("text=Nobody got it", T);
  await cy.waitForSelector("text=Nobody got it", T);
  assert.equal(await host.evaluate(() => document.querySelector(".race").__qa), "same race", "redraws keep the race");
  await host.waitForTimeout(500);
  assert.equal(await loops(host), 1, "still one race loop after redraws");

  // last song: Cy gets it one clip in (80), then the podium
  await host.click("#next");
  await host.click("#skip");
  await cy.waitForSelector("#g:not([disabled])", T);
  await guess(cy, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Cy got it!", T);
  await host.waitForFunction(() => /Ana100.*Cy80.*Ben-25/.test(document.getElementById("board").textContent), null, T);
  await host.click("#next");
  await host.waitForSelector(".podium .s1 >> text=Ana", T);
  await host.waitForTimeout(3500);   // the steps rise one by one
  await shot(host, "tv-podium");
  assert.equal(await host.locator(".podium .step canvas.podium-rider").count(), 3);
  assert.equal(await host.locator(".race").count(), 0, "race gone after the podium");
  await host.waitForTimeout(500);
  assert.equal(await loops(host), 0, "no race loop left running");
  await ana.waitForSelector(".place >> text=1st", T);
  await cy.waitForSelector(".place >> text=2nd", T);
  await ben.waitForSelector(".place >> text=3rd", T);
  assert.deepEqual(env.errors, []);
  assert.deepEqual(consoleErrors, []);
});
