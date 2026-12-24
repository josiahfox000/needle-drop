// Needle Drop sprites: pixel-art riders on flying instruments, drawn in code. STUB — Task 1 replaces the art.
(function (root) {
const PARTS = {
  skin: ["Porcelain", "Peach", "Tan", "Bronze", "Brown", "Deep"],
  hair: ["Spiky", "Afro puff", "Space buns", "Long", "Mohawk", "Beanie"],
  hairColor: ["Black", "Brown", "Blonde", "Ginger", "Silver", "Pink", "Teal", "Purple"],
  outfit: ["Hoodie", "Band tee", "Leather jacket", "Cape"],
  outfitColor: ["Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Black"],
  acc: ["None", "Headphones", "Shades", "Crown", "Mic headset", "Star earrings"]
};
const INSTRUMENTS = ["Electric guitar", "Keytar", "Trumpet", "Saxophone", "Drum kit", "Violin", "Grand piano", "Harp", "Tuba", "Turntable"]
  .map((name, id) => ({ id, name }));
const FIELDS = { skin: 6, hair: 6, hairColor: 8, outfit: 4, outfitColor: 8, acc: 6, inst: 10 };
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function randomLook(seed) {
  let h = seed == null ? Math.floor(Math.random() * 2 ** 32) : hash(seed);
  const out = {};
  for (const [k, n] of Object.entries(FIELDS)) { out[k] = h % n; h = Math.floor(h / n) ^ hash(k + h); h >>>= 0; }
  return out;
}
function normalizeLook(l) {
  const out = {}, src = l && typeof l === "object" ? l : {};
  for (const [k, n] of Object.entries(FIELDS)) { const v = Math.floor(Number(src[k])); out[k] = Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : 0; }
  return out;
}
function riderGrid(look) {
  const l = normalizeLook(look), c = ["#e33", "#f80", "#fd2", "#3c5", "#2bb", "#36f", "#93f", "#222"][l.outfitColor];
  return Array.from({ length: 20 }, (_, y) => Array.from({ length: 24 }, (_, x) => (x > 6 && x < 16 && y > 4 && y < 16) ? c : ""));
}
function drawRider(canvas, look, { frame = 0, scale = 4, flip = false } = {}) {
  const g = riderGrid(look, frame), ctx = canvas.getContext("2d");
  canvas.width = g[0].length * scale; canvas.height = g.length * scale;
  ctx.save(); if (flip) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  g.forEach((row, y) => row.forEach((col, x) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x * scale, y * scale, scale, scale); } }));
  ctx.restore();
}
function riderCanvas(look, opts) { const c = document.createElement("canvas"); c.className = "rider"; drawRider(c, look, opts); return c; }
const api = { PARTS, INSTRUMENTS, randomLook, normalizeLook, riderGrid, drawRider, riderCanvas };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NDSprites = api;
})(typeof window !== "undefined" ? window : globalThis);
