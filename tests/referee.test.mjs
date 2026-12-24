import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { isMatch } = req("../match.js");
const { createReferee, restoreReferee, resolveClaim, standings, assignInstrument } = req("../referee.js");

const STAGES = [0.5, 1, 2, 4, 8, 16], POINTS = [100, 80, 60, 40, 20, 10];
const make = () => createReferee({ songs: [{ title: "Toxic" }, { title: "Hey Jude" }], stages: STAGES, points: POINTS, penalty: 25, isMatch });
const g = (key, pid, text, song) => ({ key, pid, text, song });

test("judge: blind guess before any clip can win 100", () => {
  const r = make(); r.start();
  assert.deepEqual(r.judge(g("k1", "p1", "toxic", 0)), { type: "win", pid: "p1", pts: 100 });
  assert.equal(r.state.phase, "won");
  assert.deepEqual(r.state.winner, { pid: "p1", pts: 100 });
});
test("judge: wrong guess is -25 every time", () => {
  const r = make(); r.start();
  assert.deepEqual(r.judge(g("k1", "p1", "baby", 0)), { type: "wrong", pid: "p1", delta: -25 });
  assert.deepEqual(r.judge(g("k2", "p1", "baby", 0)), { type: "wrong", pid: "p1", delta: -25 });
});
test("judge: points follow the stage", () => {
  const r = make(); r.start(); r.skip(); r.skip();
  assert.equal(r.judge(g("k1", "p1", "toxic", 0)).pts, 60);
});
test("judge: second correct guess after a win is ignored", () => {
  const r = make(); r.start();
  r.judge(g("k1", "p1", "toxic", 0));
  assert.deepEqual(r.judge(g("k2", "p2", "toxic", 0)), { type: "ignored" });
});
test("judge: wrong guess after a win is ignored", () => {
  const r = make(); r.start();
  r.judge(g("k1", "p1", "toxic", 0));
  assert.deepEqual(r.judge(g("k2", "p2", "baby", 0)), { type: "ignored" });
});
test("judge: guess for another song is ignored", () => {
  const r = make(); r.start(); r.judge(g("k1", "p1", "toxic", 0)); r.next();
  assert.deepEqual(r.judge(g("k2", "p2", "toxic", 0)), { type: "ignored" });
  assert.equal(r.state.song, 1);
});
test("judge: same key twice is ignored", () => {
  const r = make(); r.start();
  r.judge(g("k1", "p1", "baby", 0));
  assert.deepEqual(r.judge(g("k1", "p1", "baby", 0)), { type: "ignored" });
});
test("judge: ignored before start", () => {
  const r = make();
  assert.deepEqual(r.judge(g("k1", "p1", "toxic", 0)), { type: "ignored" });
});
test("skip: false on last stage; canReveal only there", () => {
  const r = make(); r.start();
  assert.equal(r.canReveal(), false);
  for (let i = 0; i < 5; i++) assert.equal(r.skip(), true);
  assert.equal(r.state.stage, 5);
  assert.equal(r.skip(), false);
  assert.equal(r.canReveal(), true);
});
test("reveal: no winner, phase revealed; next() after last song → podium", () => {
  const r = make(); r.start();
  for (let i = 0; i < 5; i++) r.skip();
  r.reveal();
  assert.equal(r.state.phase, "revealed"); assert.equal(r.state.winner, null);
  r.next(); assert.equal(r.state.phase, "playing"); assert.equal(r.state.stage, 0);
  r.judge(g("k1", "p1", "hey jude", 1)); r.next();
  assert.equal(r.state.phase, "podium");
});
test("reveal: refused before the last stage", () => {
  const r = make(); r.start(); r.reveal();
  assert.equal(r.state.phase, "playing");
});
test("snapshot/restore keeps song, stage and processed keys", () => {
  const r = make(); r.start(); r.skip(); r.judge(g("k1", "p1", "baby", 0));
  const r2 = restoreReferee(JSON.parse(JSON.stringify(r.snapshot())), { isMatch });
  assert.deepEqual(r2.state, r.state);
  assert.deepEqual(r2.judge(g("k1", "p1", "baby", 0)), { type: "ignored" });
  assert.equal(r2.judge(g("k2", "p1", "toxic", 0)).pts, 80);
});
test("resolveClaim: new name → create", () => {
  const out = resolveClaim({ p1: { name: "Chloe", uid: "u1", online: true } }, "u2", "Sam");
  assert.equal(out.action, "create"); assert.ok(out.pid && out.pid !== "p1");
});
test("resolveClaim: same name differing in case/space while online is taken", () => {
  assert.equal(resolveClaim({ p1: { name: "Chloe", uid: "u1", online: true } }, "u2", " chloe ").action, "taken");
});
test("resolveClaim: same name while offline → reassign p1", () => {
  assert.deepEqual(resolveClaim({ p1: { name: "Chloe", uid: "u1", online: false } }, "u2", "CHLOE"), { action: "reassign", pid: "p1" });
});
test("resolveClaim: own uid → same", () => {
  assert.deepEqual(resolveClaim({ p1: { name: "Chloe", uid: "u1", online: true } }, "u1", "chloe"), { action: "same", pid: "p1" });
});
test("standings: ties share a place", () => {
  const s = standings({ a: { name: "A", score: 100, joinedAt: 2 }, b: { name: "B", score: 100, joinedAt: 1 }, c: { name: "C", score: -25, joinedAt: 0 } });
  assert.deepEqual(s.map(x => [x.pid, x.place]), [["b", 1], ["a", 1], ["c", 3]]);
});
test("judge: winner keeps the name for the TV", () => {
  const r = make(); r.start();
  r.judge({ key: "k1", pid: "p1", name: "Chloe", text: "toxic", song: 0 });
  assert.deepEqual(r.state.winner, { pid: "p1", name: "Chloe", pts: 100 });
  const r2 = restoreReferee(JSON.parse(JSON.stringify(r.snapshot())), { isMatch });
  assert.equal(r2.state.winner.name, "Chloe");
});

const rider = (inst, joinedAt) => ({ name: "x", joinedAt, look: { skin: 0, hair: 0, hairColor: 0, outfit: 0, outfitColor: 0, acc: 0, inst } });
test("assignInstrument: free instrument → wanted", () => {
  assert.equal(assignInstrument({ a: rider(2, 1), b: rider(5, 2) }, "b", 5), 5);
  assert.equal(assignInstrument({ a: rider(2, 1) }, "b", 7), 7);
});
test("assignInstrument: taken by an earlier joiner → lowest free", () => {
  assert.equal(assignInstrument({ a: rider(0, 1), b: rider(0, 2), c: rider(1, 3) }, "b", 0), 2);
});
test("assignInstrument: the earlier joiner keeps it", () => {
  assert.equal(assignInstrument({ a: rider(0, 1), b: rider(0, 2) }, "a", 0), 0);
});
test("assignInstrument: same joinedAt → lower pid wins", () => {
  assert.equal(assignInstrument({ a: rider(4, 5), b: rider(4, 5) }, "a", 4), 4);
  assert.equal(assignInstrument({ a: rider(4, 5), b: rider(4, 5) }, "b", 4), 0);
});
test("assignInstrument: players without a look don't hold anything", () => {
  assert.equal(assignInstrument({ a: { name: "a", joinedAt: 1 }, b: rider(0, 2) }, "b", 0), 0);
});
test("assignInstrument: all 10 taken → wanted (duplicates allowed)", () => {
  const ps = {}; for (let i = 0; i < 10; i++) ps["p" + i] = rider(i, i);
  ps.late = rider(3, 99);
  assert.equal(assignInstrument(ps, "late", 3), 3);
});
