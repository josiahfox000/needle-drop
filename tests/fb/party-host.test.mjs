import { test, after } from "node:test";
import assert from "node:assert/strict";
import { setup, hostToLobby } from "./party-helpers.mjs";

const env = await setup();
after(() => env.close());

test("host: paste songs → lobby shows a room code and QR", async () => {
  const p = await env.page();
  const code = await hostToLobby(p, env.url);
  assert.match(code, /^[A-HJ-NP-Z]{4}$/);
  assert.ok(await p.$("#qr svg, #qr img"), "QR code shown");
  assert.match(await p.evaluate(() => location.hash), new RegExp(`^#host=${code}$`));
  await p.waitForFunction(() => /3 songs ready/.test(document.getElementById("loadmsg")?.textContent || ""), null, { timeout: 30000 });
  assert.deepEqual(env.errors, []);
});

test("host: without Firebase config, party mode says it isn't set up", async () => {
  const p = await env.page();
  await p.route(/config\.js/, r => r.fulfill({ contentType: "text/javascript", body: "window.NEEDLE_CONFIG={songsPerGame:10}" }));
  await p.goto(env.url);
  await p.click("#party");
  assert.match(await p.textContent("#app"), /Party mode isn't set up yet/);
});
