// Rider Race review focus on the real TV: riders with no look, a full 12-player track, a host reload mid-game.
// (Same-instrument and negative/zero scores are covered in picker.test.mjs, race-flow.test.mjs and e2e/race.test.mjs.)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby, joinAs, answer } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };
const TV = { viewport: { width: 1280, height: 720 } };
const shot = (p, name) => process.env.QA_SHOTS ? p.screenshot({ path: `${process.env.QA_SHOTS}/qa-${name}.png` }) : null;
const guess = async (p, text) => { await p.fill("#g", text); await p.click(".go"); };
const box = (p, sel) => p.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }, sel);
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const riderX = (p, name) => p.evaluate(n => {
  const l = [...document.querySelectorAll("#board .lane")].find(l => l.querySelector(".tag b").textContent === n);
  return l.querySelector(".racer").getBoundingClientRect().left - document.querySelector(".race-lanes").getBoundingClientRect().left;
}, name);

async function lobby() {
  const host = await env.page(TV);
  const code = await hostToLobby(host, env.url);
  await host.waitForFunction(() => /songs ready/.test(document.getElementById("loadmsg").textContent), null, { timeout: 30000 });
  return { host, code };
}

test("a player with no rider yet (still in the picker) races as a random rider, through to the podium", async () => {
  const { host, code } = await lobby();
  const ana = await env.page(), zed = await env.page();
  await joinAs(ana, env.url, code, "Ana");
  await zed.goto(`${env.url}#join=${code}`); await zed.fill("#nick", "Zed"); await zed.click("#joinbtn");
  await zed.waitForSelector("#ready", T);   // Zed never finishes the picker
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane canvas").length === 2, null, T);
  await host.click("#begin");
  await host.waitForFunction(() => [...document.querySelectorAll("#board .lane")].filter(l => l.querySelector("canvas")?.width).length === 2, null, T);
  assert.match(await host.textContent("#board"), /Zed0/);
  for (let song = 0; song < 3; song++) {
    for (let i = 0; i < 5; i++) await host.click("#skip");
    await host.click("#reveal");
    await host.waitForSelector("text=Nobody got it", T);
    await host.click("#next");
  }
  await host.waitForSelector(".podium .step >> text=Zed", T);
  assert.equal(await host.locator(".podium canvas.podium-rider").count(), 2);
  assert.deepEqual(env.errors, []);
});

test("12 players: lanes fit the TV track, names readable, nothing runs under the side panel", async () => {
  const { host, code } = await lobby();
  const names = Array.from({ length: 12 }, (_, i) => "Player" + (i + 1));
  for (const n of names) await joinAs(await env.page(), env.url, code, n);
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane").length === 12, null, { timeout: 30000 });
  await host.click("#begin");
  await host.waitForFunction(() => document.querySelectorAll("#board .lane canvas").length === 12, null, T);
  await host.waitForTimeout(1200);
  await shot(host, "tv-round-12");
  const race = await box(host, ".race"), side = await box(host, ".side"), col = await box(host, ".stage-col");
  assert.ok(!overlap(race, side) && !overlap(race, col), "race sits below the round controls and the side panel");
  assert.ok(race.bottom <= 720 + 1, `race fits a 720p screen: bottom ${race.bottom}`);
  const lanes = await host.evaluate(() => [...document.querySelectorAll("#board .lane")].map(l => {
    const r = l.getBoundingClientRect(), t = l.querySelector(".tag").getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, tagTop: t.top, tagBottom: t.bottom, fs: parseFloat(getComputedStyle(l.querySelector(".tag b")).fontSize) };
  }).sort((a, b) => a.top - b.top));
  assert.equal(lanes.length, 12);
  lanes.forEach((l, i) => {
    assert.ok(l.top >= race.top - 1 && l.bottom <= race.bottom + 1, `lane ${i} inside the track`);
    if (i) assert.ok(l.top >= lanes[i - 1].bottom - 1, `lane ${i} doesn't overlap the one above`);
    assert.ok(l.fs >= 12, `name readable: ${l.fs}px`);
  });
  assert.deepEqual(env.errors, []);
});

test("host reload mid-game: the race comes back at the right positions, without replaying the boost", async () => {
  let host;
  ({ host } = await lobby());
  const code = (await host.textContent("#roomcode")).trim(), ctx = host.context();
  const ana = await env.page(), ben = await env.page();
  await joinAs(ana, env.url, code, "Ana");
  await joinAs(ben, env.url, code, "Ben");
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane").length === 2, null, T);
  await host.click("#begin");
  await ana.waitForSelector("#g:not([disabled])", T);
  await guess(ana, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Ana got it! +100", T);
  await host.waitForTimeout(1500);
  const before = { ana: await riderX(host, "Ana"), ben: await riderX(host, "Ben") };

  await host.close();
  host = await env.page(ctx);
  await host.goto(`${env.url}#host=${code}`);
  await host.waitForSelector(".big-verdict >> text=Ana got it! +100", T);
  await host.waitForFunction(() => document.querySelectorAll("#board .lane canvas").length === 2, null, T);
  await host.waitForTimeout(150);
  const now = { ana: await riderX(host, "Ana"), ben: await riderX(host, "Ben") };
  assert.ok(Math.abs(now.ana - before.ana) < 8 && Math.abs(now.ben - before.ben) < 8, `same spots: ${JSON.stringify({ before, now })}`);
  assert.equal(await host.locator(".pop, .lane.boost, .juice-burst").count(), 0, "no boost replayed");
  assert.doesNotMatch(await host.innerHTML("#board"), /NaN|Infinity/);

  // and the next song carries on from there
  await host.click("#next");
  await ben.waitForSelector("#g:not([disabled])", T);
  await guess(ben, "Nope");
  await host.waitForFunction(() => /Ana100.*Ben-25/.test(document.getElementById("board").textContent), null, T);
  assert.deepEqual(env.errors, []);
});

// iPhone: navigator.audioSession "playback" ignores the ringer switch and stops other apps' audio. That's right for
// the TV playing the songs; a phone only ever makes the short win jingle, so it must leave the phone's audio alone.
test("phones leave the iPhone audio session alone; the TV still asks for playback", async () => {
  const fakeSession = () => Object.defineProperty(navigator, "audioSession", { value: { type: "auto" }, configurable: true });
  const { host, code } = await lobby();
  await host.addInitScript(fakeSession); await host.evaluate(fakeSession);
  const ana = await env.page();
  await ana.addInitScript(fakeSession);
  await joinAs(ana, env.url, code, "Ana", { pick: p => p.click('[data-part="hair"] [data-dir="1"]') });
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane").length === 1, null, T);
  await host.click("#begin");
  await ana.waitForSelector("#g:not([disabled])", T);
  await ana.evaluate(() => { window.__jingles = []; const j = NDJuice.jingle; NDJuice.jingle = (k, o) => { __jingles.push(k); return j(k, o); }; });
  await guess(ana, await answer(host, code));
  await ana.waitForSelector("text=You got it", T);
  assert.deepEqual(await ana.evaluate(() => window.__jingles), ["win"], "the phone plays its own win jingle");
  assert.equal(await ana.evaluate(() => navigator.audioSession.type), "auto", "phone audio session untouched");
  assert.equal(await host.evaluate(() => navigator.audioSession.type), "playback", "TV plays through the ringer switch");
  assert.deepEqual(env.errors, []);
});

test("a phone reloading on its own win shows it again without replaying the flash and jingle", async () => {
  const { host, code } = await lobby();
  const ana = await env.page();
  await joinAs(ana, env.url, code, "Ana");
  await host.waitForFunction(() => document.querySelectorAll(".race-box.lobby .lane").length === 1, null, T);
  await host.click("#begin");
  await ana.waitForSelector("#g:not([disabled])", T);
  await guess(ana, await answer(host, code));
  await ana.waitForSelector(".flash", { state: "attached", ...T });
  await ana.addInitScript(() => { window.__flashes = 0;
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.classList?.contains("flash") || n.classList?.contains("juice-burst")) window.__flashes++; })))
      .observe(document, { childList: true, subtree: true }); });
  await ana.reload();
  await ana.waitForSelector("text=You got it", T);
  await ana.waitForSelector("#myloop canvas", T);
  await ana.waitForTimeout(600);
  assert.equal(await ana.evaluate(() => window.__flashes), 0, "no second celebration after a reload");
  assert.deepEqual(env.errors, []);
});
