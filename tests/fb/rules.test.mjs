// Database rules, against the Firebase emulator (run with: npm run test:fb)
import { test, before, after, beforeEach } from "node:test";
import fs from "node:fs";
import { createRequire } from "node:module";
const { initializeTestEnvironment, assertSucceeds, assertFails } = createRequire(import.meta.url)("@firebase/rules-unit-testing");

let env;
const C = "JAZZ";
before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-needle-drop", database: { rules: fs.readFileSync("database.rules.json", "utf8"), host: "127.0.0.1", port: 9000 } });
});
after(() => env?.cleanup());
beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async c => {
    await c.database().ref("rooms/" + C).set({
      host: "host", createdAt: Date.now(), songCount: 10,
      state: { phase: "playing", song: 2, stage: 0 },
      players: { p1: { name: "Chloe", uid: "u1", score: 0, online: true, joinedAt: 1 }, p2: { name: "Sam", uid: "u2", score: 0, online: true, joinedAt: 2 } }
    });
  });
});
const db = uid => env.authenticatedContext(uid).database();
const room = (uid, code = C) => db(uid).ref("rooms/" + code);
const SV = { ".sv": "timestamp" };

test("rules: host creates room; second create fails", async () => {
  await assertSucceeds(room("h2", "BEEP").update({ host: "h2", createdAt: SV, songCount: 10, state: { phase: "lobby", song: 0, stage: 0 } }));
  await assertFails(room("h3", "BEEP").update({ host: "h3", createdAt: SV, songCount: 10 }));
});
test("rules: player cannot write state, score or feed", async () => {
  await assertFails(room("u1").child("state/phase").set("won"));
  await assertFails(room("u1").child("players/p1/score").set(999));
  await assertFails(room("u1").child("feed").push({ name: "x", text: "y", delta: 0 }));
  await assertSucceeds(room("host").child("players/p1/score").set(100));
});
test("rules: player can set own online, not another's", async () => {
  await assertSucceeds(room("u1").child("players/p1/online").set(false));
  await assertFails(room("u1").child("players/p2/online").set(false));
  await assertFails(room("u1").child("players/p1/uid").set("u9"));
});
test("rules: guess allowed only while playing and for current song", async () => {
  await assertSucceeds(room("u1").child("guesses/2").push({ pid: "p1", text: "toxic", at: SV }));
  await assertFails(room("u1").child("guesses/1").push({ pid: "p1", text: "toxic", at: SV }));
  await env.withSecurityRulesDisabled(c => c.database().ref(`rooms/${C}/state/phase`).set("won"));
  await assertFails(room("u1").child("guesses/2").push({ pid: "p1", text: "toxic", at: SV }));
});
test("rules: rejects guess text over 80 chars", async () => {
  await assertFails(room("u1").child("guesses/2").push({ pid: "p1", text: "x".repeat(81), at: SV }));
  await assertFails(room("u1").child("guesses/2").push({ pid: "p1", text: "", at: SV }));
});
test("rules: rejects guess with someone else's pid", async () => {
  await assertFails(room("u1").child("guesses/2").push({ pid: "p2", text: "toxic", at: SV }));
});
test("rules: claim name over 20 chars rejected; player cannot write claim result", async () => {
  await assertFails(room("u5").child("claims").push({ uid: "u5", name: "x".repeat(21) }));
  await assertFails(room("u5").child("claims").push({ uid: "u6", name: "Kev" }));
  const k = room("u5").child("claims").push().key;
  await assertSucceeds(room("u5").child("claims/" + k).set({ uid: "u5", name: "Kev" }));
  await assertFails(room("u5").child(`claims/${k}/result`).set("p9"));
  await assertSucceeds(room("host").child(`claims/${k}/result`).set("p9"));
});
test("rules: room older than a day can be deleted, a new one cannot", async () => {
  await assertFails(room("u1").remove());
  await env.withSecurityRulesDisabled(c => c.database().ref(`rooms/OLDY`).set({ host: "x", createdAt: Date.now() - 2 * 86400000 }));
  await assertSucceeds(room("u1", "OLDY").remove());
});
test("rules: anyone signed in can read a room; signed-out cannot", async () => {
  await assertSucceeds(room("u7").once("value"));
  await assertFails(env.unauthenticatedContext().database().ref("rooms/" + C).once("value"));
});
const LOOK = { skin: 1, hair: 2, hairColor: 7, outfit: 3, outfitColor: 4, acc: 5, inst: 9 };
test("rules: player can write own look, not someone else's; host can fix it", async () => {
  await assertSucceeds(room("u1").child("players/p1/look").set(LOOK));
  await assertFails(room("u1").child("players/p2/look").set(LOOK));
  await assertFails(room("u9").child("players/p1/look").set(LOOK));
  await assertSucceeds(room("host").child("players/p2/look").set({ ...LOOK, inst: 0 }));
});
test("rules: look must be exactly the 7 whole-number fields in range", async () => {
  const bad = [{ ...LOOK, extra: 1 }, { ...LOOK, inst: 10 }, { ...LOOK, skin: -1 }, { ...LOOK, hair: 6 }, { ...LOOK, hairColor: 8 },
    { ...LOOK, outfit: 4 }, { ...LOOK, outfitColor: 8 }, { ...LOOK, acc: 6 }, { ...LOOK, inst: 1.5 }, { ...LOOK, skin: "1" }];
  const { acc, ...missing } = LOOK; bad.push(missing);
  for (const l of bad) await assertFails(room("u1").child("players/p1/look").set(l));
  await assertFails(room("host").child("players/p1/look").set({ ...LOOK, inst: 12 }));
  await assertFails(room("u1").child("players/p1/look/inst").set(11));
  await assertSucceeds(room("u1").child("players/p1/look").set({ skin: 0, hair: 0, hairColor: 0, outfit: 0, outfitColor: 0, acc: 0, inst: 0 }));
});
