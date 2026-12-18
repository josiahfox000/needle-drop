import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { isMatch } = createRequire(import.meta.url)("../match.js");

test("isMatch forgives small typos and punctuation", () => {
  assert.equal(isMatch("mr brightsid", "Mr. Brightside"), true);
});
test("isMatch handles words inside brackets", () => {
  assert.equal(isMatch("i cant get no satisfaction", "(I Can't Get No) Satisfaction"), true);
});
test("isMatch ignores remaster suffixes", () => {
  assert.equal(isMatch("hey jude", "Hey Jude - Remastered 2015"), true);
});
test("isMatch rejects wrong titles and empty guesses", () => {
  assert.equal(isMatch("baby", "Toxic"), false);
  assert.equal(isMatch("", "Toxic"), false);
});
