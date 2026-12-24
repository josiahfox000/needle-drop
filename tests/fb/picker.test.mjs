// Rider picker on the phone: build a rider, pick an instrument, host keeps one rider per instrument.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby, joinAs } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };
const until = async (fn, ms = 15000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("timeout"); await new Promise(r => setTimeout(r, 100)); } };
// Players as Firebase has them, read through the host's relay.
const players = host => host.evaluate(async () => {
  const r = await ND.partyKit.relay(), c = location.hash.split("=")[1];
  return new Promise(res => { let got = false; const off = r.onPlayers(c, p => { if (!got) { got = true; res(p); setTimeout(() => off()); } }); });
});
const byName = (ps, n) => Object.entries(ps).find(([, p]) => p.name === n);
const headerInst = p => p.evaluate(() => document.getElementById("myrider")?.dataset.inst);

async function lobby() {
  const host = await env.page();
  const code = await hostToLobby(host, env.url);
  return { host, code };
}

test("picker: two phones both grab instrument 0 → one gets moved; pad header shows the rider", async () => {
  const { host, code } = await lobby();
  const a = await env.page(), b = await env.page();
  for (const [p, n] of [[a, "Ana"], [b, "Ben"]]) {
    await p.goto(`${env.url}#join=${code}`); await p.fill("#nick", n); await p.click("#joinbtn");
    await p.waitForSelector("#ready", T);
    assert.match(await p.textContent(".picker"), /Build your rider/);
    assert.match(await p.textContent(".picker"), /Pick your ride/);
    assert.equal(await p.locator(".pk-inst").count(), 10);
    await p.click('[data-part="hair"] [data-dir="1"]');
    await p.click('.pk-inst[data-inst="0"]');
  }
  await Promise.all([a.click("#ready"), b.click("#ready")]);
  await a.waitForSelector(".pad canvas.rider", T);
  await b.waitForSelector(".pad canvas.rider", T);
  const ps = await until(async () => {
    const ps = await players(host), x = byName(ps, "Ana")?.[1].look, y = byName(ps, "Ben")?.[1].look;
    return x && y && x.inst !== y.inst ? ps : null;
  });
  const insts = [byName(ps, "Ana")[1].look.inst, byName(ps, "Ben")[1].look.inst];
  assert.ok(insts.includes(0), `someone keeps instrument 0: ${insts}`);
  await until(async () => (await headerInst(a)) === String(insts[0]) && (await headerInst(b)) === String(insts[1]));
  const saved = await a.evaluate(() => JSON.parse(localStorage.getItem("nd_look")));
  assert.deepEqual({ ...saved, inst: insts[0] }, byName(ps, "Ana")[1].look);
  assert.deepEqual(env.errors, []);
});

test("picker: a stale duplicate is fixed by the host and the phone's header follows", async () => {
  const { host, code } = await lobby();
  const a = await env.page(), b = await env.page();
  await joinAs(a, env.url, code, "Ana", { pick: p => p.click('.pk-inst[data-inst="4"]') });
  await a.waitForSelector(".pad canvas.rider", T);
  await joinAs(b, env.url, code, "Ben");
  await b.waitForSelector(".pad canvas.rider", T);
  // Ben's phone saw Ana's instrument as taken in the picker
  assert.notEqual(byName(await players(host), "Ben")[1].look.inst, 4);
  // ...but a late write puts Ben on Ana's instrument anyway: the host moves him
  await b.evaluate(async c => {
    const r = await ND.partyKit.relay(), pid = JSON.parse(localStorage.getItem("nd_party_player_" + c)).pid;
    const look = JSON.parse(localStorage.getItem("nd_look"));
    await r.setLook(c, pid, { ...look, inst: 4 });
  }, code);
  await until(async () => { const ps = await players(host); return byName(ps, "Ben")[1].look.inst !== 4 && byName(ps, "Ana")[1].look.inst === 4; });
  await until(async () => (await headerInst(b)) !== "4");
  assert.deepEqual(env.errors, []);
});

test("picker: taken instruments are greyed with the owner's name; rejoin skips the picker", async () => {
  const { code } = await lobby();
  const a = await env.page(), b = await env.page();
  await joinAs(a, env.url, code, "Ana", { pick: p => p.click('.pk-inst[data-inst="7"]') });
  await a.waitForSelector(".pad canvas.rider", T);
  await b.goto(`${env.url}#join=${code}`); await b.fill("#nick", "Ben"); await b.click("#joinbtn");
  await b.waitForSelector('.pk-inst[data-inst="7"].taken', T);
  assert.match(await b.textContent('.pk-inst[data-inst="7"]'), /Taken by Ana/);
  assert.ok(await b.$eval('.pk-inst[data-inst="7"]', el => el.disabled));
  await b.click("#ready");
  await b.waitForSelector(".pad canvas.rider", T);
  await a.reload();
  await a.waitForSelector(".pad canvas.rider", T);
  assert.equal(await a.$("#ready"), null);
  assert.equal(await headerInst(a), "7");
  assert.deepEqual(env.errors, []);
});
