// Fixes from the final review: stale guesses, name races, winner after reload, audio after reload.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby, joinAs, answer } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };
const guess = async (p, text) => { await p.fill("#g", text); await p.click(".go"); };
const boardHas = (host, re) => host.waitForFunction(r => new RegExp(r).test(document.getElementById("board")?.textContent || ""), re, T);
async function party(names) {
  const host = await env.page();
  const code = await hostToLobby(host, env.url);
  await host.waitForFunction(() => /songs ready/.test(document.getElementById("loadmsg").textContent), null, { timeout: 30000 });
  const phones = [];
  for (const n of names) { const p = await env.page(); await joinAs(p, env.url, code, n); phones.push(p); }
  await boardHas(host, names.at(-1));
  return { host, code, phones };
}

test("guess queued for the previous song is ignored", async () => {
  const { host, phones: [sam] } = await party(["Sam"]);
  await host.click("#begin");
  for (let i = 0; i < 5; i++) await host.click("#skip");
  // slow network on the host: each score write takes 2s
  await host.evaluate(async () => { const r = await ND.partyKit.relay(); const f = r.setScore; r.setScore = (...a) => ND.sleep(2000).then(() => f(...a)); });
  await sam.waitForSelector("#g:not([disabled])", T);
  await guess(sam, "Nope one");
  await guess(sam, "Nope two");
  await host.waitForTimeout(300);
  await host.click("#reveal"); await host.click("#next");
  await host.waitForTimeout(5000);
  await boardHas(host, "Sam-25$");
});

test("two phones claiming the same name at once: one gets taken", async () => {
  const { host, code } = await party(["Chloe"]);
  const a = await env.page(), b = await env.page();
  await Promise.all([a.goto(`${env.url}#join=${code}`), b.goto(`${env.url}#join=${code}`)]);
  await Promise.all([a.fill("#nick", "Sam"), b.fill("#nick", "Sam")]);
  await Promise.all([a.click("#joinbtn"), b.click("#joinbtn")]);
  const seen = await Promise.race([a.waitForSelector("text=That name's taken", T).then(() => "a"), b.waitForSelector("text=That name's taken", T).then(() => "b")]);
  assert.ok(seen);
  const winner = seen === "a" ? b : a;
  await winner.click("#ready", T);
  await winner.waitForSelector("text=Waiting for the host", T);
});

test("phone goes back to the name form when its seat is taken over", async () => {
  const { host, code, phones: [chloe] } = await party(["Chloe"]);
  await chloe.waitForSelector("text=Waiting for the host", T);
  await host.evaluate(async c => { const r = await ND.partyKit.relay(); const pid = Object.keys(JSON.parse(localStorage.getItem("nd_party_host_" + c)).scores)[0]; await r.setPlayerUid(c, pid, "someone-else"); }, code);
  await chloe.waitForSelector("text=Someone else is playing as Chloe", T);
});

test("host reload during a win still shows the winner; Play wakes precise audio", async () => {
  const { host, code, phones: [chloe] } = await party(["Chloe"]);
  await host.click("#begin");
  await chloe.waitForSelector("#g:not([disabled])", T);
  await guess(chloe, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Chloe got it! +100", T);
  await host.reload();
  await host.waitForSelector(".big-verdict >> text=Chloe got it! +100", T);
  await host.click("#next");
  await host.reload();
  await host.click("#play");
  await host.waitForFunction(() => ND.audioMode?.() === "precise", null, T);
});
