// Party survives a host reload, a phone dropping out, and late joiners.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby, joinAs, answer } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };
const guess = async (p, text) => { await p.fill("#g", text); await p.click(".go"); };
const boardHas = (host, re) => host.waitForFunction(r => new RegExp(r).test(document.getElementById("board")?.textContent || ""), re, T);

test("host reload resumes and judges queued guesses; rejoin keeps points; late joiner can play", async () => {
  let host = await env.page();
  const hostCtx = host.context();
  const code = await hostToLobby(host, env.url);
  await host.waitForFunction(() => /songs ready/.test(document.getElementById("loadmsg").textContent), null, { timeout: 30000 });
  const chloe = await env.page(), sam = await env.page();
  await joinAs(chloe, env.url, code, "Chloe");
  await joinAs(sam, env.url, code, "Sam");
  await boardHas(host, "Sam");
  await host.click("#begin");
  await chloe.waitForSelector("#g:not([disabled])", T);
  const title = await answer(host, code);

  // host tab dies mid-song; guesses keep coming
  await host.close();
  await guess(sam, "Baby");
  await guess(chloe, title);
  host = await env.page(hostCtx);
  await host.goto(`${env.url}#host=${code}`);
  await host.waitForSelector(".big-verdict >> text=Chloe got it! +100", T);
  await boardHas(host, "Sam-25");

  // Chloe's phone drops out; she rejoins on a new phone and keeps her points
  await chloe.context().close();
  await host.waitForSelector("#board li.off", T);
  const chloe2 = await env.page();
  await joinAs(chloe2, env.url, code, "chloe");
  await chloe2.waitForFunction(() => document.getElementById("score")?.textContent === "100", null, T);

  // Kev shows up late, starts at 0 and can play
  await host.click("#next");
  const kev = await env.page();
  await joinAs(kev, env.url, code, "Kev");
  await boardHas(host, "Kev0");
  await kev.waitForSelector("#g:not([disabled])", T);
  await guess(kev, "Nope");
  await boardHas(host, "Kev-25");
  assert.deepEqual(env.errors, []);
});
