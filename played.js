// Needle Drop: remembers which songs each playlist already used on this device, so new games pick fresh ones.
(function (root) {
const clean = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const songKey = s => s.raw ? clean(s.raw) : clean(s.title) + "|" + clean(s.artist);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Unplayed songs first (shuffled), then played ones (shuffled) as backup.
function order(songs, playedKeys) {
  const played = new Set(playedKeys || []);
  return [...shuffle(songs.filter(s => !played.has(songKey(s)))), ...shuffle(songs.filter(s => played.has(songKey(s))))];
}
// Adds this game's songs to the playlist's history. Once every song has been used, it starts over from this game.
function remember(history, list, keys, total) {
  const id = clean(list), h = { ...(history || {}) };
  const all = new Set([...(h[id] || []), ...keys]);
  h[id] = all.size >= total ? [...new Set(keys)] : [...all];
  return h;
}
const api = { songKey, order, remember };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NDPlayed = api;
})(typeof window !== "undefined" ? window : globalThis);
