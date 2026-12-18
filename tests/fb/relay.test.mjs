// relay.js against the Firebase emulator: a host and a player talking through it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/database";
globalThis.firebase = firebase;
const { createRelay } = createRequire(import.meta.url)("../../relay.js");

const base = { firebase: { apiKey: "demo-key", projectId: "demo-needle-drop", databaseURL: "http://127.0.0.1:9000?ns=demo-needle-drop-default-rtdb" },
  emulator: { db: "http://127.0.0.1:9000", auth: "http://127.0.0.1:9099" } };
const host = createRelay({ ...base, appName: "host" });
const phone = createRelay({ ...base, appName: "phone" });
after(() => { host.close(); phone.close(); });
const until = (f, ms = 5000) => new Promise((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { const v = f(); if (v) { clearInterval(i); res(v); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error("timeout")); } }, 30); });

test("relay: claim → host answers → guess reaches host in order", async () => {
  const code = "RLAY", hostUid = await host.ready(), phoneUid = await phone.ready();
  assert.notEqual(hostUid, phoneUid);
  await host.createRoom(code, 10);
  await assert.rejects(phone.createRoom(code, 10), /exists/);
  host.onClaims(code, async (key, c) => { await host.addPlayer(code, "p1", { name: c.name, uid: c.uid }); await host.answerClaim(code, key, "p1"); });
  assert.equal(await phone.claim(code, "Chloe"), "p1");
  await phone.setOnline(code, "p1");
  let players = null; phone.onPlayers(code, p => players = p);
  await until(() => players?.p1?.online === true);
  await host.setState(code, { phase: "playing", song: 0, stage: 0 });
  let state = null; phone.onState(code, s => state = s);
  await until(() => state?.phase === "playing");
  const got = []; host.onGuesses(code, 0, (k, g) => got.push(g.text));
  await phone.guess(code, 0, "p1", "baby");
  await phone.guess(code, 0, "p1", "toxic");
  await until(() => got.length === 2);
  assert.deepEqual(got, ["baby", "toxic"]);
  const feed = []; phone.onFeed(code, (k, f) => feed.push(f));
  await host.pushFeed(code, { pid: "p1", name: "Chloe", text: "baby", delta: -25, song: 0 });
  await until(() => feed.length === 1);
  await host.setScore(code, "p1", -25);
  await until(() => players.p1.score === -25);
});
