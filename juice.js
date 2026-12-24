// Needle Drop juice: synth jingles, pixel music-note bursts, flashes, shakes, rolling numbers.
// Everything is best effort: no Web Audio, locked audio or a missing element never throws.
(function () {
const calm = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

// ---------- audio ----------
// Share app.js's AudioContext (it's the one the iPhone unlocked inside a tap). Pages without one (party phones)
// get their own, made on the first tap so the win jingle isn't silent later. Not through ND.initAudio: that sets
// the iPhone audio session to "playback" (ignores the ringer switch, stops the phone's own music), which is for the TV.
let own = null;
function audio(make) {
  try {
    const shared = window.ND?.audioCtx?.();
    if (shared) return shared;
    if (!make) return own;
    const AC = window.AudioContext || window.webkitAudioContext;
    return own ||= AC ? new AC() : null;
  } catch { return null; }
}
function unlock() {
  const c = audio(true);
  try { if (c && c.state !== "running") c.resume().catch(() => {}); } catch {}
  if (c?.state === "running") ["pointerdown", "keydown", "touchend"].forEach(ev => removeEventListener(ev, unlock, true));
}
["pointerdown", "keydown", "touchend"].forEach(ev => addEventListener(ev, unlock, { capture: true, passive: true }));

// one note: osc type, freq (and optional glide to f2), start t, length, volume
function tone(c, out, { type = "square", f, f2, t, len, vol, detune = 0, attack = 0.008 }) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
}
const semi = (base, n) => base * 2 ** (n / 12);

const SONGS = {
  // bright 5-note arpeggio up (C E G C E), sparkly square + triangle octave, soft bass thump, two twinkles on top
  win(c, out, t, p) {
    const base = 523.25 * p, step = 0.068;
    [0, 4, 7, 12, 16].forEach((n, i) => {
      const f = semi(base, n), last = i === 4, len = last ? 0.42 : 0.12;
      tone(c, out, { type: "square", f, t: t + i * step, len, vol: last ? 0.11 : 0.09 });
      tone(c, out, { type: "triangle", f: f * 2, t: t + i * step, len: len * 0.8, vol: 0.06 });
    });
    tone(c, out, { type: "sine", f: 196 * p, f2: 70 * p, t, len: 0.22, vol: 0.32, attack: 0.004 });
    tone(c, out, { type: "triangle", f: semi(base * 4, 7), t: t + 5 * step + 0.02, len: 0.12, vol: 0.035 });
    tone(c, out, { type: "triangle", f: semi(base * 4, 12), t: t + 5 * step + 0.09, len: 0.16, vol: 0.03 });
  },
  // short, low, detuned "nope"
  bonk(c, out, t, p) {
    const f = 150 * p;
    tone(c, out, { type: "square", f, f2: f * 0.55, t, len: 0.16, vol: 0.07, detune: -18 });
    tone(c, out, { type: "square", f: f * 1.01, f2: f * 0.56, t, len: 0.16, vol: 0.05, detune: 22 });
  },
  // podium flourish: da-da-da DAAA, then a held major chord with a bass walk
  fanfare(c, out, t, p) {
    const b = 392 * p;
    [[0, 0, 0.1], [4, 0.11, 0.1], [7, 0.22, 0.1], [12, 0.33, 0.28], [7, 0.62, 0.1], [12, 0.73, 0.9]].forEach(([n, d, len]) => {
      tone(c, out, { type: "square", f: semi(b, n), t: t + d, len, vol: 0.09 });
      tone(c, out, { type: "triangle", f: semi(b, n) * 2, t: t + d, len: len * 0.9, vol: 0.04 });
    });
    [4, 7].forEach(n => tone(c, out, { type: "triangle", f: semi(b, n), t: t + 0.73, len: 0.9, vol: 0.05 }));
    [[-24, 0], [-17, 0.33], [-24, 0.73]].forEach(([n, d]) => tone(c, out, { type: "sine", f: semi(b, n), t: t + d, len: 0.3, vol: 0.25 }));
  }
};

function jingle(kind, { pitch = 1 } = {}) {
  try {
    const c = audio(true), song = SONGS[kind];
    if (!c || !song) return;
    if (c.state === "suspended") c.resume().catch(() => {});
    const p = Math.max(0.5, Math.min(2, Number(pitch) || 1));
    const out = c.createGain();
    out.gain.value = kind === "bonk" ? 0.6 : 0.9;
    out.connect(c.destination);
    song(c, out, c.currentTime + 0.01, p);
    setTimeout(() => { try { out.disconnect(); } catch {} }, 2500);
  } catch {}
}

// ---------- pixel music notes ----------
const GLYPHS = [
  ["....##..", "....###.", "....#.##", "....#..#", "....#...", "....#...", ".####...", "#####...", "#####...", ".###...."],
  ["...#######", "...#######", "...#.....#", "...#.....#", "...#.....#", "...#.....#", ".###...###", "####..####", "####..####", ".##....##."]
];
const COLORS = ["#ffd23f", "#ffd23f", "#f4f2ea", "#2ee6c9"];
const sprites = {};
function sprite(g, color) {   // glyph → data URL, with a 1px dark outline so it reads on any background
  const key = g + color;
  if (sprites[key]) return sprites[key];
  const rows = GLYPHS[g], w = rows[0].length + 2, h = rows.length + 2;
  const on = (x, y) => rows[y - 1]?.[x - 1] === "#";
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const x2 = cv.getContext("2d");
  if (!x2) return "";
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (on(x, y)) { x2.fillStyle = color; x2.fillRect(x, y, 1, 1); }
    else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => on(x + dx, y + dy))) { x2.fillStyle = "#141109"; x2.fillRect(x, y, 1, 1); }
  }
  return sprites[key] = { url: cv.toDataURL(), w, h };
}

function notes(el, { count = 14 } = {}) {
  try {
    if (!el?.getBoundingClientRect || calm()) return;
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const box = document.createElement("div");
    box.className = "juice-burst"; box.style.left = cx + "px"; box.style.top = cy + "px";
    let longest = 0;
    for (let i = 0; i < count; i++) {
      const s = sprite(i % 2, COLORS[i % COLORS.length]);
      if (!s) continue;
      const n = document.createElement("i"), px = 3 + (i % 3 === 0 ? 1 : 0);
      n.className = "note";
      n.style.cssText = `width:${s.w * px}px;height:${s.h * px}px;background-image:url(${s.url})`;
      box.append(n);
      // fan out mostly upward, then fall with gravity
      const a = (-90 + (Math.random() * 2 - 1) * 75) * Math.PI / 180, v = 360 + Math.random() * 340;
      const vx = Math.cos(a) * v, vy = Math.sin(a) * v, g = 1200, dur = 0.85 + Math.random() * 0.4, spin = (Math.random() * 2 - 1) * 50;
      longest = Math.max(longest, dur);
      if (n.animate) n.animate(Array.from({ length: 9 }, (_, k) => {
        const t = dur * k / 8;
        return { transform: `translate(-50%,-50%) translate(${vx * t}px,${vy * t + g * t * t / 2}px) rotate(${spin * k / 8}deg) scale(${k ? 1 : 0.4})`, opacity: k < 5 ? 1 : 1 - (k - 4) / 4 };
      }), { duration: dur * 1000, easing: "linear", fill: "forwards" });
    }
    document.body.append(box);
    setTimeout(() => box.remove(), longest * 1000 + 120);
  } catch {}
}

// ---------- flash, shake, rolling numbers ----------
function flash(color = "#ffd23f") {
  try {
    if (calm()) return;
    const f = document.createElement("div");
    f.className = "flash"; f.style.background = color;
    document.body.append(f);
    setTimeout(() => f.remove(), 600);
  } catch {}
}
function shake(el = document.body) {
  try {
    if (!el?.classList || calm()) return;
    el.classList.remove("juice-shake"); void el.offsetWidth; el.classList.add("juice-shake");
    clearTimeout(el._ndShake); el._ndShake = setTimeout(() => el.classList.remove("juice-shake"), 500);
  } catch {}
}
function rollNumber(el, from, to, ms = 700) {
  try {
    if (!el) return;
    from = Number(from) || 0; to = Number(to) || 0;
    const id = el._ndRoll = (el._ndRoll || 0) + 1;
    if (calm() || !(ms > 0) || from === to) { el.textContent = to; return; }
    const t0 = performance.now();
    el.textContent = from;
    const step = now => {
      if (el._ndRoll !== id) return;
      const k = Math.min(1, (now - t0) / ms);
      el.textContent = k < 1 ? Math.round(from + (to - from) * (1 - (1 - k) ** 3)) : to;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { if (el._ndRoll === id) el.textContent = to; }, ms + 80);   // land even if frames stall (hidden tab)
  } catch { try { el.textContent = to; } catch {} }
}

window.NDJuice = { jingle, notes, flash, shake, rollNumber };
})();
