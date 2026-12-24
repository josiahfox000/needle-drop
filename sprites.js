// Needle Drop sprites: pixel-art riders on flying instruments, drawn in code.
// Art is authored as ASCII layers with a palette key per layer, composed back-to-front:
// trail, instrument back, cape, hair back, legs, outfit, head, face, hair, accessory, instrument front.
// Layers marked `ring` get an automatic 1px dark outline painted over whatever is behind them.
(function (root) {
const W = 36, H = 30;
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

// ---- palettes ----------------------------------------------------------------------------
const OUT = "#1b1626";
const SKIN = [   // [base, shade, blush]
  ["#ffe7d6", "#f2bfa6", "#ff9fae"], ["#ffd2ad", "#e9a47c", "#ff8f8f"], ["#e8b07e", "#c48655", "#f0767a"],
  ["#c88a58", "#a0663c", "#e06a6a"], ["#9a603c", "#764528", "#d0605e"], ["#6e4129", "#502c1b", "#b8504e"]];
const HAIR = [   // [highlight, base, shade]
  ["#5d5a7e", "#38344f", "#25223a"], ["#b98458", "#8a5a3b", "#643c27"], ["#fff2a6", "#f4cf5a", "#cf9e35"],
  ["#ffa463", "#e5742c", "#b4501d"], ["#f4f6ff", "#c9cfe2", "#959cb8"], ["#ffbadb", "#ff7ab4", "#d64e8c"],
  ["#93f5e4", "#3dcfbd", "#22998f"], ["#cdb0ff", "#9a6bff", "#6f45d2"]];
const CLOTH = [  // [highlight, base, shade]
  ["#ff8079", "#e8424a", "#ae2a3c"], ["#ffbd6e", "#ff8a2b", "#cc5f1b"], ["#fff28c", "#ffd23f", "#d8a020"],
  ["#93e886", "#45c25a", "#2c8b46"], ["#84ece3", "#2bc3c3", "#1a8c98"], ["#8cb2ff", "#3f7bff", "#2a52c4"],
  ["#cc9aff", "#9a52e6", "#6a34ae"], ["#6a6482", "#3d3850", "#28243a"]];
// shared instrument colors
const BRASS = { Y: "#ffd84a", y: "#d39b1e", V: "#fff6c4", Z: "#8a5a10" };
const SILVER = { g: "#d4d8ea", G: "#8b91ad" };

// Characters every layer understands (resolved from the look); a layer's own pal wins.
function roles(l) {
  const sk = SKIN[l.skin], hr = HAIR[l.hairColor], cl = CLOTH[l.outfitColor];
  return {
    o: OUT, S: sk[0], s: sk[1], b: sk[2],
    j: hr[0], H: hr[1], h: hr[2],
    k: cl[0], C: cl[1], c: cl[2],
    e: "#231c30", w: "#fffaf0", W: "#d9d3e6", m: "#a8445a",
    P: "#46558c", p: "#2e3866", F: "#f4f0ea", f: "#b9b2c8", r: "#ff5a5a",
    Y: "#ffd84a", y: "#d39b1e", Z: "#fff6c4", g: "#d4d8ea", G: "#8b91ad"
  };
}

// ---- layer helper ------------------------------------------------------------------------
// paint `art` rows at (x,y); "." and unknown chars are transparent. ring: 1px outline around the layer.
function stamp(g, art, x, y, R, pal, ring) {
  const col = (ch) => (pal && pal[ch]) || R[ch] || "";
  const wmax = Math.max(...art.map(r => r.length));
  if (ring) {
    const filled = (r, c) => r >= 0 && r < art.length && c >= 0 && c < art[r].length && col(art[r][c]) !== "";
    for (let r = -1; r <= art.length; r++) for (let c = -1; c <= wmax; c++)
      if (!filled(r, c) && (filled(r - 1, c) || filled(r + 1, c) || filled(r, c - 1) || filled(r, c + 1))) put(g, x + c, y + r, OUT);
  }
  art.forEach((row, r) => { for (let c = 0; c < row.length; c++) { const v = col(row[c]); if (v) put(g, x + c, y + r, v); } });
}
function put(g, x, y, v) { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = v; }

// ---- character ---------------------------------------------------------------------------
const HX = 17, HY = 6;            // head origin (12x11), chin row = HY+10
const HEAD = [
  "...SSSSSS...",
  ".SSSSSSSSSS.",
  "SSSSSSSSSSSS",
  "SSSSSSSSSSSS",
  "SSSSSSSSSSSS",
  "SSSSSSSSSSSS",
  "SSSSSSSSSSSS",
  "sSSSSSSSSSSS",
  ".sSSSSSSSSSS",
  "..ssSSSSSSS.",
  "....sssss..."];
const FACE = [   // eyes, blush, smile, ear (no outline)
  "............",
  "............",
  "............",
  "............",
  "............",
  ".......e..e.",
  "...s...e..e.",
  "..ss..b...b.",
  "........mm..",
  "............"];

// Hair box origin (HX-2, HY-3): head occupies box cols 2..13, rows 3..13. top = first used row (crown sits there).
const HAIRS = [
  { top: 0, art: [   // Spiky
    "......j...j.....",
    "....HHH..HH..H..",
    "..HHHHHHHHHHHH..",
    ".HHjjHHHHHHHHHH.",
    "HHHHHHHHjjHHHHH.",
    ".HHHHHHHHHHHHHHH",
    "HHHHHHHHHHHHHHH.",
    ".HHHHhHHhHHhHH..",
    "HHHHh...h...h...",
    ".HHHh...........",
    "..hh............"] },
  { top: 0, art: [   // Afro puff
    "...HHHHHHHH.....",
    ".HHHHjjHHHHHH...",
    "HHHHjjHHHHHHHH..",
    "HHHHHHHHHHhHHHH.",
    "HHhHHHHHHHHHHHH.",
    "HHHHHHhHHHHHHHHH",
    "HHHHHHHHHHhhhhh.",
    "hHHHHHHhh.......",
    ".hHHHh..........",
    "..hhh..........."] },
  { top: 0, art: [   // Space buns
    "...hHH....HHh...",
    "..HHjHH..HjHHH..",
    "..HHHHH..HHHHH..",
    "...hHHHHHHHHh...",
    "..HHHjjHHHHHHH..",
    ".HHHHHHHHHHHHHH.",
    ".HHHHHHHHHHHHHH.",
    ".HHHHHhHHhHHhH..",
    ".HHHh...........",
    "..Hh............"] },
  { top: 2, art: [   // Long
    "................",
    "................",
    ".....HHHHHH.....",
    "...HHHjjHHHHH...",
    "..HHHjjHHHHHHH..",
    ".HHHHHHHHHHHHHH.",
    ".HHHHHHHHHHHHHHH",
    "HHHHHHHHhHHhHhH.",
    "HHHHHh..h.......",
    "HHHHh...........",
    "HHHHh...........",
    "jHHHH...........",
    "HjHHHh..........",
    ".HHHHh..........",
    ".hHHHh..........",
    "..hHHh..........",
    "..hHh...........",
    "...h............"] },
  { top: 0, art: [   // Mohawk: tall fin, shaved sides
    "......H.H.H.....",
    ".....HHHHHHH....",
    "....HjjHHHHHH...",
    "....HjHHHHHHHH..",
    "....hHHHHHHHhh..",
    ".....h.h.h......",
    "................",
    "..h............."] },
  { top: 0, art: [   // Beanie (knit in outfit color, white cuff), hair poking out
    "......TT........",
    ".....TttT.......",
    "....KKKKKKK.....",
    "..KKKkKKKKKKK...",
    ".KKkKKKKKKKKKK..",
    ".KKKKKKKKKKKKKK.",
    ".UUUUUUUUUUUUUU.",
    "HHHHHHHhHHhH....",
    "HHHHh...........",
    ".HHHh...........",
    "..hh............"], pal: (R) => ({ K: R.C, k: R.k, U: R.w, T: R.w, t: R.W }) }
];

// Body box origin (BX,BY). Torso y17-21, thigh y22-23, shin y24-25, shoe y26; hand grips ~(28,22).
const BX = 16, BY = 17;
const LEGS = [
  ".............",
  ".............",
  ".............",
  ".............",
  ".............",
  "...PPPPPPPP..",
  "...pPPPPPPPP.",
  ".........PPp.",
  ".........PPp.",
  "........FFFFf"];
const OUTFITS = [
  [ // Hoodie: hood lump on the back, drawstrings, kangaroo pocket
    "..c.CCCCk....",
    "..cCCCwCCk...",
    "...cCCwCCCk..",
    "...cCCCCCcCk.",
    "...ckkkkC.cC.",
    "...cccccc..SS",
    "...........SS"],
  [ // Band tee: short sleeves, bare forearm, white star logo
    "....CCCCk....",
    "...cCCCCCk...",
    "...cCCwwCCC..",
    "...cCCwCCcSS.",
    "...cCwwC...S.",
    "...cccccc..SS",
    "...........SS"],
  [ // Leather jacket: open front over a white tee, silver zip, popped collar
    "...kkCCk.....",
    "...cCCwwCk...",
    "...cCCwwCCk..",
    "...cCCwwGcCk.",
    "...cCCwwG.cC.",
    "...cGcccc..SS",
    "...........SS"],
  [ // Cape: tunic + gold clasp; the cape itself is a separate layer behind
    "....YyY......",
    "...WwwwwwW...",
    "...WwwwwwwW..",
    "...WwwwwwWwW.",
    "...WwwwwW.Ww.",
    "...WyyyyW..SS",
    "...........SS"]
];
const CAPE = [   // billows behind the rider (drawn at BX-6), 4 flutter frames
  [".......kCC", ".....kCCCC", "...kCCCCcc", ".kCCCCCcc.", "CCCCcccc..", "cCcc.cc...", "c..c......"],
  [".......kCC", "......kCCC", "...kCCCCcc", "..kCCCCcc.", "kCCCccc...", "CCc.cc....", ".c..c....."],
  [".......kCC", ".....kCCCC", "....kCCCcc", "..kCCCCcc.", ".CCCCccc..", "CCcc.c....", "c...c....."],
  [".......kCC", ".....kCCCC", "...kCCCCcc", "kCCCCCcc..", "cCCcccc...", ".cc.cc....", "..c......."]];

function accLayers(a, top) {
  switch (a) {
    case 1: return [{ x: HX + 1, y: HY - 2, ring: true, art: [   // headphones: band over the top, cup on the ear
      "...GGGGGG...",
      "..G......G..",
      ".G..........",
      ".G..........",
      ".G..........",
      "GG..........",
      "kCC.........",
      "kCC.........",
      "kCC.........",
      ".c.........."], pal: { G: "#5d5772" } }];
    case 2: return [{ x: HX + 4, y: HY + 5, art: [   // shades
      "oooooooo",
      "...eZoeZ",
      "....o.oo"], pal: { e: "#2a2240", Z: "#7ff3ff" } }];
    case 3: return [{ x: HX + 3, y: HY - 3 + top - 3, ring: true, art: [
      "Y..Y..Y",
      "YY.Y.YY",
      "YYrYbYY",
      "yyyyyyy"], pal: { b: "#4fc3ff" } }];
    case 4: return [{ x: HX + 1, y: HY + 5, art: [   // mic headset: earpiece + thin boom to the mouth
      ".oo......",
      "oGGo.....",
      "oGGg.....",
      ".oo.g....",
      ".....gggee"], pal: { e: "#ff5a7a", G: "#5d5772", g: "#b9b2c8" } }];
    case 5: return [{ x: HX + 2, y: HY + 8, ring: true, art: [
      ".Y.",
      "YZY",
      ".Y."] }];
    default: return [];
  }
}

// ---- instruments -------------------------------------------------------------------------
// back: drawn before the rider; front: after. tail: [x,y] where the trail starts; trail: note color.
const INST = [
  { name: "Electric guitar", trail: "#ff7a8a", tail: [7, 23], back: { x: 7, y: 18, ring: true, art: [
    "RRr...........................",
    "rRRr..........................",
    "rrRRrr........................",
    ".rrRRRrr......................",
    "..rrRRrkkr................gg.g",
    "...rrrrkkwsnnnnfnnnfnnnfnnnnNN",
    "...dddrkkwsnnnnfnnnfnnnfnnnNNN",
    "..dddrrkkr................g.gg",
    ".ddddrrr......................",
    "ddddrr........................",
    "dddr.........................."], pal: { r: "#e8424a", R: "#ff8a80", d: "#a82838", k: "#2a2438", w: "#fffaf0", s: "#d4d8ea", n: "#efc77e", N: "#b5873c", f: "#9a6a2c", g: "#d4d8ea" } } },
  { name: "Keytar", trail: "#ff8ad8", tail: [7, 22], back: { x: 6, y: 19, ring: true, art: [
    "..kkkkkkkkkkkkkkkk...........",
    ".kKwbwbwwbwbwbwwbk...........",
    ".kKwbwbwwbwbwbwwbk.........q.",
    ".kKwwwwwwwwwwwwwwk........qqq",
    ".kKwwwwwwwwwwwwwwkkkkkkkkkqQqq",
    "..kddddddddddddddmdmdmdmdmqqq",
    "...kkkkkkkkkkkkkk..........q."], pal: { k: "#e0409a", K: "#ff8ad0", d: "#a52a72", m: "#3a3548", b: "#231c30", w: "#fffaf0", q: "#6ff2ff", Q: "#ffffff" } } },
  { name: "Trumpet", trail: "#ffe066", tail: [5, 22], back: { x: 4, y: 16, ring: true, art: [
    "Z...........................",
    "YZ.....................VV.VV.VV",
    "YYZ....................yy.yy.yy",
    "YYYy...................YV.YV.YV",
    "YYYYy..................YV.YV.YV",
    "YYYYYyy................YV.YV.YV",
    "YYYYYYYyyyyyyyyyyyyyyyyYVyYVyYVyy",
    "YYYVVVVVVVVVVVVVVVVVVVVVVVVVVVVYgg",
    "YYYYYYYyyyyyyyyyyyyyyyyyyyyyyyyy.",
    "YYYYYyy...Yy...........YV.YV.YV",
    "YYYy......YVVVVVVVVVVVVVVVVVVVy",
    "YYy.......yyyyyyyyyyyyyyyyyyyy.",
    "Y.............................."], pal: { ...BRASS, g: "#d4d8ea" } } },
  { name: "Saxophone", trail: "#ffc04a", tail: [7, 14], back: { x: 6, y: 13, ring: true, art: [
    "yYYYYYYy....................",
    "yZZZZZZy....................",
    ".yVYYYy.....................",
    "..VYYy......................",
    "..VYYy......................",
    "..VYYy...................ee",
    "..VYYy..................yy..",
    "..VYYYy................yy...",
    "..VYYYYy..............yYy...",
    "..yVYYYYYYyyyyyyyyyyyyYYy...",
    "...yVVVVVVVVVVVVVVVVVVVy....",
    "....yYwYYwYYwYYwYYwYYy......",
    ".....yyyyyyyyyyyyyyyy......."], pal: { ...BRASS, w: "#fff6e0", e: "#2a2438" } } },
  { name: "Drum kit", trail: "#ff6a6a", tail: [6, 22], back: { x: 6, y: 14, ring: true, art: [
    "...........................yYYYYYy",
    ".............................G....",
    ".............................G....",
    "....rrrr.....................G....",
    "..rrwwwwrrRRRRRRRRRRR........G....",
    ".rwwwwwwwwrdddddddddd........G....",
    ".rwwwwLwwwrrrrrrrrrrr........G....",
    "rwwwwLLLwwwrgrrrgrrrr.gwwwwwwgG...",
    "rwwwLLLLLwwrgrrrgrrrr.gGGGGGGgG...",
    "rwwwwLLLwwwrrrrrrrrrr.ggggggggG...",
    ".rwwwLwLwwrrrrrrrrrrr.gGGGGGGgG...",
    ".rwwwwwwwwrdddddddddd.gwwwwwwg.G..",
    "..rrwwwwrrdddddddddd...G....G...G.",
    "....rrrr..............G......G...."], pal: { r: "#e8424a", R: "#ff9a8a", d: "#b02a3a", w: "#f4f0ea", L: "#ffd84a", Y: "#ffd84a", y: "#d39b1e", ...SILVER } } },
  { name: "Violin", trail: "#ffb36a", tail: [7, 22], back: { x: 7, y: 17, ring: true, art: [
    "..nnnnn....nnnn...............",
    ".nNNNNNn..nNNNNn..............",
    "nNNNNNNNnnNNNNNNn.............",
    "nNNkNNNNNNNNNkNNn.........p.p.",
    "nNNNkNNNbNNNkNNNn........qqqqq",
    "tssssssssssssssssskkkkkkkkqQQqq",
    "tNNNNNNNbNNNNNNNnkkkkkkkkkqqQq.",
    "nNNNkNNNNNNNkNNNn........qqqqq",
    "nNNkNNNNNNNNNkNNn.........p.p.",
    ".nNNNNNn..nNNNNn..............",
    "..nnnnn....nnnn..............."], pal: { n: "#8a4a22", N: "#d27f36", k: "#2a2438", t: "#2a2438", s: "#f4e0b0", b: "#fff6e0", q: "#8a4a22", Q: "#d27f36", p: "#2a2438" } } },
  { name: "Grand piano", trail: "#b8a0ff", tail: [6, 23], back: { x: 6, y: 11, ring: true, art: [
    ".L.............................",
    ".LL............................",
    ".LlL...........................",
    ".LLlL..........................",
    "..LLlLL........................",
    "..LLLlLL.......................",
    "..LLLLlLLL.....................",
    "...LLLLLlLLL...................",
    "...LLLLLLLlLLL.................",
    "...LLLLLLLLLlLLL...............",
    "...LLLLLLLLLLLlLLL.............",
    "...P..YYYYYYYYYYYYYYYY.........",
    "..kkkkkkkkkkkkkkkkkkkkkkkkkbwbwb",
    ".kKKKKKKKKKKKKKKKKKKKKKKKKKwwwww",
    "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.",
    ".kkkkkkkkkkkkkkkkkkkkkkkkkkkkk..",
    "...yy...........yy.......yy.....",
    "...oo...........oo.......oo....."], pal: { k: "#2a2438", K: "#5d5772", L: "#3a3550", l: "#6a6482", P: "#ffd84a", w: "#fffaf0", b: "#231c30", Y: "#ffd84a", y: "#ffd84a", o: "#8b91ad" } } },
  { name: "Harp", trail: "#ffe08a", tail: [7, 25], back: { x: 7, y: 12, ring: true, art: [
    "..........................yYYy",
    "................yYYYYYYYYYYYYy",
    "...............nn.w.w.w.w.wYY.",
    "................nnw.w.w.w.wYY.",
    ".................nn.w.w.w.wYY.",
    "..................nnw.w.w.wYY.",
    "...................nn.w.w.wYY.",
    "....................nnw.w.wYY.",
    ".....................nn.w.wYY.",
    "......................nnw.wYY.",
    ".......................nn.wYY.",
    "..........................wYY.",
    "YnnnnnnnnnnnnnnnnnnnnnnnnnnYYy",
    ".NNNNNNNNNNNNNNNNNNNNNNNNNNNy."], pal: { n: "#a5683c", N: "#7a4a26", w: "#fff6e0", ...BRASS } } },
  { name: "Tuba", trail: "#ffd84a", tail: [6, 12], back: { x: 5, y: 11, ring: true, art: [
    ".yYYYYYYYYYy....................",
    ".yZZZZZZZZZy....................",
    "..yVYYYYYYy.....................",
    "...yVYYYYy......................",
    "....VYYYy...............VV.VV.VV",
    "....VYYYy...............yy.yy.yy",
    "....VYYYy...............YV.YV.YV",
    "....VYYYy...............YV.YV.YVgg",
    "....VYYYy...............YV.YV.YVY.",
    "...VYYYYYyyyyyyyyyyyyyyyYVyYVyYVy.",
    "..YVVVVVVVVVVVVVVVVVVVVVVVVVVVVYy.",
    ".YVYyyyyyyyyyyyyyyyyyyyyyyyyYYYy..",
    ".YVy.....................yYYy.....",
    ".YVy......................YYy.....",
    ".YVVVVVVVVVVVVVVVVVVVVVVVVYy......",
    "..yYYYYYYYYYYYYYYYYYYYYYYy........",
    "...yyyyyyyyyyyyyyyyyyyyyy........."], pal: { ...BRASS, g: "#d4d8ea" } } },
  { name: "Turntable", trail: "#7ff3ff", tail: [6, 23], back: { x: 5, y: 18, ring: true, art: [
    "...........G....................",
    "....kkkkkkGkk...................",
    "..kkkKkkkkGkkkk.................",
    ".kkKkkkrrrGkkkkk..........aqa...",
    "gkKkkkrrwrrkkkkkgggggggggggggggg",
    "ggkkkkkrrrkkkkkgggggggggggqqgqqg",
    "gggkkkkkkkkkkkggggggggggggggggg.",
    "GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG..",
    "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD..",
    ".DDDDDDDDDDDDDDDDDDDDDDDDDDDDD..",], pal: { k: "#231c30", K: "#5d5772", r: "#e8424a", w: "#fffaf0", D: "#3a3548", a: "#ff5a7a", q: "#7ff3ff", ...SILVER } } }
];

// ---- trail -------------------------------------------------------------------------------
const NOTES = [["..oo", "..o.", "..o.", "ooo.", "oo.."], ["oooo", "o..o", "o..o", "o.oo", "..oo"]];
function trailLayers(inst, frame) {
  const [tx, ty] = inst.tail, col = inst.trail, out = [];
  [[-1, 4, col], [1, 5, "#ffffff"], [3, 3, col]].forEach(([dy, len, c], i) => {   // speed streaks
    const off = (frame * 2 + i * 3) % 7;
    out.push({ x: tx - len - off, y: ty + dy, art: ["l".repeat(len)], pal: { l: c } });
  });
  const nx = tx - 4 - frame, ny = ty - 7 + [0, -1, -1, 0][frame];             // a drifting note
  out.push({ x: nx, y: ny, art: NOTES[0], pal: { o: col } });
  const sp = [[-6, 4], [-3, -3], [-7, 0], [-2, 5]][frame];                       // twinkle
  out.push({ x: tx + sp[0], y: ty + sp[1], art: frame % 2 ? [".w.", "wZw", ".w."] : ["Z"], pal: { w: col, Z: "#ffffff" } });
  return out;
}

// ---- compose -----------------------------------------------------------------------------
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
function riderGrid(look, frame) {
  const l = normalizeLook(look), f = ((Math.floor(Number(frame)) || 0) % 4 + 4) % 4;
  const R = roles(l), g = Array.from({ length: H }, () => Array(W).fill(""));
  const inst = INST[l.inst], hair = HAIRS[l.hair], bob = f >= 2 ? 1 : 0;
  const L = (layer, dy = bob) => stamp(g, layer.art, layer.x, layer.y + dy, R, typeof layer.pal === "function" ? layer.pal(R) : layer.pal, layer.ring);
  trailLayers(inst, f).forEach(t => L(t, 0));
  L(inst.back);
  if (l.outfit === 3) L({ x: BX - 6, y: BY, ring: true, art: CAPE[f] });
  L({ x: BX, y: BY, ring: true, art: LEGS });
  L({ x: BX, y: BY, ring: true, art: OUTFITS[l.outfit] });
  L({ x: HX, y: HY, ring: true, art: HEAD });
  L({ x: HX, y: HY, art: FACE });
  L({ x: HX - 2, y: HY - 3, ring: true, art: hair.art, pal: hair.pal });
  accLayers(l.acc, hair.top).forEach(a => L(a));
  if (inst.front) L(inst.front);
  return g;
}
function drawRider(canvas, look, { frame = 0, scale = 4, flip = false } = {}) {
  const g = riderGrid(look, frame), ctx = canvas.getContext("2d");
  canvas.width = W * scale; canvas.height = H * scale;
  ctx.imageSmoothingEnabled = false;
  ctx.save(); if (flip) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  g.forEach((row, y) => row.forEach((col, x) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x * scale, y * scale, scale, scale); } }));
  ctx.restore();
}
function riderCanvas(look, opts) { const c = document.createElement("canvas"); c.className = "rider"; drawRider(c, look, opts); return c; }
const api = { PARTS, INSTRUMENTS, W, H, randomLook, normalizeLook, riderGrid, drawRider, riderCanvas };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NDSprites = api;
})(typeof window !== "undefined" ? window : globalThis);
