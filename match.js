// Needle Drop title matching: forgiving of typos, punctuation, "feat." and remaster suffixes.
// Works in the browser (window.NDMatch) and in Node tests (module.exports).
(function (root) {
function norm(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*[\(\[].*?[\)\]]/g, " ")        // (feat. X), [Remastered]
    .replace(/\s+-\s+.*$/, "")                    // " - Remastered 2011"
    .replace(/\b(feat|ft)\b\.?.*$/, "")
    .replace(/&/g, "and").replace(/[^a-z0-9 ]/g, "")
    .replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
}
function loose(s) { // keeps words inside brackets, for titles like "(I Can't Get No) Satisfaction"
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+-\s+.*$/, "").replace(/&/g, "and").replace(/[^a-z0-9 ]/g, "")
    .replace(/^the\s+/, "").replace(/\s+/g, " ").trim();
}
function lev(a, b) {
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function close(g, t) {
  if (!g || !t) return false;
  if (g === t) return true;
  const tol = t.length <= 4 ? 0 : t.length <= 8 ? 1 : Math.floor(t.length * 0.2);
  return lev(g, t) <= tol;
}
function isMatch(guess, title) {
  const g1 = norm(guess), g2 = loose(guess);
  return close(g1, norm(title)) || close(g2, loose(title)) || close(g1, loose(title));
}
const api = { norm, loose, lev, close, isMatch };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NDMatch = api;
})(typeof window !== "undefined" ? window : globalThis);
