// A whole party: host on the TV, two phones, a name thief, a reveal, and the podium.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby, joinAs, answer } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());
const T = { timeout: 15000 };

const guess = async (p, text) => { await p.fill("#g", text); await p.click(".go"); };
const text = (p, sel) => p.textContent(sel);

test("party: join, wrong and right guesses, name thief, reveal, podium", async () => {
  const host = await env.page();
  const code = await hostToLobby(host, env.url);
  await host.waitForFunction(() => /songs ready/.test(document.getElementById("loadmsg").textContent), null, { timeout: 30000 });

  const chloe = await env.page(), sam = await env.page();
  await joinAs(chloe, env.url, code, "Chloe");
  await joinAs(sam, env.url, code, "Sam");
  await host.waitForFunction(() => /Chloe/.test(document.getElementById("board").textContent) && /Sam/.test(document.getElementById("board").textContent), null, T);
  await chloe.waitForSelector("text=Waiting for the host", T);

  await host.click("#begin");
  await sam.waitForSelector("#g:not([disabled])", T);
  await guess(sam, "Baby");
  await host.waitForFunction(() => /Sam guessed Baby/.test(document.getElementById("feed").textContent) && /-25/.test(document.getElementById("feed").textContent), null, T);
  await sam.waitForFunction(() => document.getElementById("score").textContent.trim() === "-25", null, T);
  await sam.waitForSelector("#mywrong >> text=Baby", T);

  await guess(chloe, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Chloe got it! +100", T);
  await chloe.waitForSelector("text=You got it", T);
  const first = await answer(host, code);
  await sam.waitForSelector("text=Chloe got it", T);
  assert.match(await text(sam, ".result"), new RegExp(first));

  const thief = await env.page();
  await joinAs(thief, env.url, code, " chloe ");
  await thief.waitForSelector("text=That name's taken", T);

  await host.click("#next");
  await sam.waitForSelector("#g:not([disabled])", T);
  await guess(sam, "<img src=x onerror=alert(1)>");
  await host.waitForFunction(() => /<img src=x onerror=alert\(1\)>/.test(document.getElementById("feed").textContent), null, T);
  assert.equal(await host.$("#feed img"), null, "html in a guess renders as text");

  for (let i = 0; i < 5; i++) await host.click("#skip");
  await host.click("#reveal");
  await host.waitForSelector("text=Nobody got it", T);
  await chloe.waitForSelector("text=Nobody got it", T);

  await host.click("#next");
  await chloe.waitForSelector("#g:not([disabled])", T);
  await guess(chloe, await answer(host, code));
  await host.waitForSelector(".big-verdict >> text=Chloe got it!", T);
  await host.click("#next");
  await host.waitForSelector(".podium .s1 >> text=Chloe", T);
  await chloe.waitForSelector(".place >> text=1st", T);
  await sam.waitForSelector(".place >> text=2nd", T);
  assert.deepEqual(env.errors, []);
});
