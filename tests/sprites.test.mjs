import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../sprites.js");

const KEYS = { skin: 6, hair: 6, hairColor: 8, outfit: 4, outfitColor: 8, acc: 6, inst: 10 };
const INST_NAMES = ["Electric guitar", "Keytar", "Trumpet", "Saxophone", "Drum kit", "Violin", "Grand piano", "Harp", "Tuba", "Turntable"];

test("normalizeLook({}) fills all 7 fields in range", () => {
  const l = S.normalizeLook({});
  assert.deepEqual(Object.keys(l).sort(), Object.keys(KEYS).sort());
  for (const [k, n] of Object.entries(KEYS)) assert.ok(Number.isInteger(l[k]) && l[k] >= 0 && l[k] < n, k);
});

test("normalizeLook clamps out-of-range values and never throws", () => {
  const l = S.normalizeLook({ inst: 99, skin: -3 });
  assert.equal(l.inst, 9);
  assert.equal(l.skin, 0);
  for (const bad of [null, undefined, 5, "x", [], { hair: "abc", acc: NaN }]) {
    const n = S.normalizeLook(bad);
    for (const [k, max] of Object.entries(KEYS)) assert.ok(n[k] >= 0 && n[k] < max);
  }
});

test("randomLook is deterministic for a seed and always in range", () => {
  assert.deepEqual(S.randomLook("abc"), S.randomLook("abc"));
  for (let i = 0; i < 100; i++) {
    const l = S.randomLook("p" + i);
    for (const [k, n] of Object.entries(KEYS)) assert.ok(Number.isInteger(l[k]) && l[k] >= 0 && l[k] < n, k);
  }
  const unseeded = S.randomLook();
  for (const [k, n] of Object.entries(KEYS)) assert.ok(unseeded[k] >= 0 && unseeded[k] < n);
});

test("PARTS lists have the spec'd lengths", () => {
  for (const k of ["skin", "hair", "hairColor", "outfit", "outfitColor", "acc"]) assert.equal(S.PARTS[k].length, KEYS[k], k);
  assert.deepEqual(S.PARTS.hair, ["Spiky", "Afro puff", "Space buns", "Long", "Mohawk", "Beanie"]);
  assert.deepEqual(S.PARTS.outfit, ["Hoodie", "Band tee", "Leather jacket", "Cape"]);
  assert.deepEqual(S.PARTS.acc, ["None", "Headphones", "Shades", "Crown", "Mic headset", "Star earrings"]);
});

test("INSTRUMENTS has the 10 names in order", () => {
  assert.equal(S.INSTRUMENTS.length, 10);
  S.INSTRUMENTS.forEach((it, i) => { assert.equal(it.id, i); assert.equal(it.name, INST_NAMES[i]); });
});

function cells(g) { return g.flat(); }

test("riderGrid has one size for 50 random looks x 4 frames, valid cells", () => {
  const ref = S.riderGrid(S.randomLook("ref"), 0);
  const H = ref.length, W = ref[0].length;
  assert.ok(W >= 24 && H >= 20);
  for (let i = 0; i < 50; i++) {
    const look = S.randomLook("look" + i);
    for (let f = 0; f < 4; f++) {
      const g = S.riderGrid(look, f);
      assert.equal(g.length, H);
      for (const row of g) {
        assert.equal(row.length, W);
        for (const c of row) assert.ok(c === "" || /^#[0-9a-f]{6}$/.test(c), `bad cell ${c}`);
      }
    }
  }
});

test("every part combination draws something and keeps the size", () => {
  const ref = S.riderGrid({}, 0);
  for (const [k, n] of Object.entries(KEYS)) for (let v = 0; v < n; v++) {
    const g = S.riderGrid({ ...S.normalizeLook({}), [k]: v }, v % 4);
    assert.equal(g.length, ref.length); assert.equal(g[0].length, ref[0].length);
    assert.ok(cells(g).filter(Boolean).length > 100, `${k}=${v} too empty`);
  }
});

test("looks differing only in hairColor differ in at least 8 cells", () => {
  for (let hair = 0; hair < 6; hair++) {
    const a = cells(S.riderGrid({ hair, hairColor: 0 }, 0)), b = cells(S.riderGrid({ hair, hairColor: 5 }, 0));
    assert.ok(a.filter((c, i) => c !== b[i]).length >= 8, `hair ${hair}`);
  }
});

test("each part value changes the picture", () => {
  for (const [k, n] of Object.entries(KEYS)) {
    const seen = new Set();
    for (let v = 0; v < n; v++) seen.add(JSON.stringify(S.riderGrid({ [k]: v }, 0)));
    assert.equal(seen.size, n, k);
  }
});

test("frames animate: 0 and 2 differ for every instrument", () => {
  for (let inst = 0; inst < 10; inst++) {
    const a = cells(S.riderGrid({ inst }, 0)), b = cells(S.riderGrid({ inst }, 2));
    assert.ok(a.some((c, i) => c !== b[i]), `inst ${inst}`);
  }
});

test("riderGrid tolerates junk look and frame", () => {
  const g = S.riderGrid(null, 7), ref = S.riderGrid({}, 0);
  assert.equal(g.length, ref.length);
  assert.doesNotThrow(() => S.riderGrid(undefined, undefined));
});
