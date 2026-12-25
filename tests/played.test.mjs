import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { songKey, order, remember } = createRequire(import.meta.url)("../played.js");

const S = n => Array.from({ length: n }, (_, i) => ({ title: "Song " + i, artist: "A" }));

test("songKey: same song from Spotify or pasted text gets one key, case and spacing ignored", () => {
  assert.equal(songKey({ title: "Hey Jude", artist: "The Beatles" }), songKey({ title: " hey  jude", artist: "the beatles " }));
  assert.equal(songKey({ raw: "Toxic - Britney Spears" }), songKey({ raw: "toxic -  britney spears" }));
});
test("order: songs not played yet come first, played ones go to the back", () => {
  const songs = S(6), played = [songKey(songs[0]), songKey(songs[1]), songKey(songs[2])];
  const out = order(songs, played);
  assert.equal(out.length, 6);
  assert.deepEqual(new Set(out.slice(0, 3).map(songKey)), new Set(songs.slice(3).map(songKey)));
});
test("remember: adds this game's songs to the playlist's history", () => {
  const songs = S(20), h = remember({}, "Road trip", songs.slice(0, 5).map(songKey), songs.length);
  assert.equal(h["road trip"].length, 5);
  const h2 = remember(h, "Road Trip", songs.slice(5, 10).map(songKey), songs.length);
  assert.equal(h2["road trip"].length, 10);
});
test("remember: once every song has been played, history starts over with just this game", () => {
  const songs = S(12);
  let h = remember({}, "Mix", songs.slice(0, 10).map(songKey), 12);
  h = remember(h, "Mix", [...songs.slice(10), ...songs.slice(0, 8)].map(songKey), 12);
  assert.deepEqual(new Set(h.mix), new Set([...songs.slice(10), ...songs.slice(0, 8)].map(songKey)));
});
test("order + remember: three games of 10 from a 30-song playlist never repeat", () => {
  const songs = S(30); let h = {}; const seen = new Set();
  for (let g = 0; g < 3; g++) {
    const pick = order(songs, h.mix || []).slice(0, 10).map(songKey);
    pick.forEach(k => { assert.ok(!seen.has(k), "repeat " + k); seen.add(k); });
    h = remember(h, "mix", pick, songs.length);
  }
});
