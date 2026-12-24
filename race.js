// Needle Drop race: riders flying across the TV by score. One lane per player, one animation loop.
(function () {
const FLAG = 34, START = 14, MAX_LANE = 72, FPS = 8, GONE_MS = 3000;
const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function el(tag, cls, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
function lookFor(pid, look) {
  const S = window.NDSprites;
  return look && typeof look === "object" ? S.normalizeLook(look) : S.randomLook(String(pid));
}
const juice = (fn, ...a) => { try { window.NDJuice?.[fn]?.(...a); } catch (e) { console.error(e); } };

// Pixel sky: a few drifting clouds and twinkling stars (CSS-animated, compositor only).
function skyHtml() {
  let h = "";
  for (let i = 0; i < 22; i++) {
    const x = (i * 37 + 11) % 100, y = (i * 53 + 7) % 64;
    h += `<i class="star" style="left:${x}%;top:${y}%;animation-delay:${(i % 7) * -0.43}s"></i>`;
  }
  for (let i = 0; i < 4; i++) h += `<b class="cloud c${i}" style="top:${8 + i * 22}%;animation-delay:${i * -11}s"></b>`;
  return h;
}

function create(container, { total = 10 } = {}) {
  const root = el("div", "race");
  root.innerHTML = `<div class="race-sky" aria-hidden="true">${skyHtml()}</div>
    <div class="race-start" aria-hidden="true"></div><div class="race-flag" aria-hidden="true"><i></i></div>
    <p class="race-empty">Riders line up here…</p><div class="race-fx" aria-hidden="true"></div><ol class="race-lanes"></ol>`;
  container.appendChild(root);
  const lanesEl = root.querySelector(".race-lanes"), fx = root.querySelector(".race-fx");
  const lanes = new Map();
  let W = 0, H = 0, laneH = MAX_LANE, order = [], raf = 0, last = 0, gone = 0, dead = false, finishing = null, frameT = 0, frame = 0;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  // ---- geometry ----
  function measure() {
    const w = lanesEl.clientWidth, h = lanesEl.clientHeight;
    if (w === W && h === H) return;
    const first = !W;
    W = w; H = h; layout();
    if (first && W) lanes.forEach(snap);
  }
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
  ro?.observe(lanesEl);

  function trackLen() {
    let max = 0; lanes.forEach(l => { max = Math.max(max, l.score); });
    return Math.max(60 * Math.max(1, num(total)), max * 1.1);
  }
  const riderW = l => l.cv.width ? parseFloat(l.cv.style.width) || l.cv.width : 0;
  function targetX(l) {
    const p = clamp(l.score / trackLen(), 0, 1), end = Math.max(START, W - FLAG - riderW(l) * 0.55);
    return START + p * (end - START);
  }
  function layout() {
    const n = Math.max(1, lanes.size);
    laneH = Math.max(1, Math.min(MAX_LANE, H / n));
    root.style.setProperty("--lane", laneH + "px");
    const top = Math.max(0, (H - laneH * lanes.size) / 2);
    order.forEach((pid, rank) => {
      const l = lanes.get(pid); l.rank = rank; l.ty = top + rank * laneH;
      l.li.style.height = laneH + "px";
      sizeRider(l);
    });
    lanes.forEach(l => { if (!finishing) l.tx = targetX(l); });
  }
  function sizeRider(l) {
    const f = l.frames[0]; if (!f) return;
    const s = Math.max(1, Math.floor((laneH + 8) / f.height));
    if (l.s === s) return;
    l.s = s;
    l.cv.width = f.width * s; l.cv.height = f.height * s;
    l.cv.style.width = f.width * s + "px"; l.cv.style.height = f.height * s + "px";
    draw(l);
  }
  function draw(l) {
    const f = l.frames[frame % l.frames.length]; if (!f || !l.cv.width) return;
    const ctx = l.cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, l.cv.width, l.cv.height);
    ctx.drawImage(f, 0, 0, l.cv.width, l.cv.height);
  }
  function snap(l) { l.x = l.tx; l.y = l.ty; }

  // ---- lanes ----
  function addLane(pid) {
    const li = el("li", "lane"); li.dataset.pid = pid;
    const rider = el("div", "racer", li);
    const trail = el("div", "trail", rider), cv = el("canvas", "rider-img", rider);
    const tag = el("div", "tag", rider);
    const place = el("span", "place", tag), name = el("b", "", tag), score = el("i", "", tag);
    const l = { pid, li, rider, trail, cv, tag, place, name, score: 0, scoreEl: score, frames: [], lookKey: "", x: START, y: 0, tx: START, ty: 0,
      rank: 0, s: 0, phase: Math.random() * 6.28, boostT: -1e9, stumbleT: -1e9, isNew: true, transform: "" };
    lanes.set(pid, l);
    return l;
  }
  function setLook(l, look) {
    const lk = lookFor(l.pid, look), key = JSON.stringify(lk);
    if (key === l.lookKey) return;
    l.lookKey = key;
    try { l.frames = [0, 1, 2, 3].map(frame => window.NDSprites.riderCanvas(lk, { frame, scale: 1 })); }
    catch (e) { console.error(e); l.frames = []; }
    l.s = 0; sizeRider(l);
  }

  function update(players) {
    if (dead) return;
    const ps = players && typeof players === "object" ? players : {};
    for (const pid of [...lanes.keys()]) if (!(pid in ps)) { lanes.get(pid).li.remove(); lanes.delete(pid); }
    for (const [pid, p] of Object.entries(ps)) {
      if (!p) continue;
      const l = lanes.get(pid) || addLane(pid);
      l.score = num(p.score); l.joinedAt = num(p.joinedAt);
      l.name.textContent = String(p.name ?? "Someone");
      l.scoreEl.textContent = String(l.score);
      l.li.classList.toggle("off", !p.online);
      l.li.classList.toggle("neg", l.score < 0);
      setLook(l, p.look);
    }
    const sorted = [...lanes.values()].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt || (a.pid < b.pid ? -1 : 1));
    const next = sorted.map(l => l.pid);
    sorted.forEach((l, i) => { l.pl = i && l.score === sorted[i - 1].score ? sorted[i - 1].pl : i + 1; l.place.textContent = String(l.pl); });
    if (next.join("\n") !== order.join("\n") || sorted.some(l => !l.li.parentNode)) sorted.forEach(l => lanesEl.appendChild(l.li));   // DOM order = ranking
    order = next;
    root.classList.toggle("empty", !lanes.size);
    layout();
    lanes.forEach(l => { if (l.isNew) { l.isNew = false; snap(l); } });
    start();
  }

  // ---- effects ----
  function pop(l, text, cls) {
    const p = el("div", "pop " + cls, fx);
    p.textContent = text;
    p.style.left = (l.tx + riderW(l) / 2) + "px"; p.style.top = Math.max(l.ty + laneH * 0.1, 32) + "px";   // the top lane's pop rises ~30px: keep it inside the track
    later(() => p.remove(), 1300);
  }
  function puff(l) {
    const p = el("div", "smoke", fx);
    p.style.left = (l.x + 2) + "px"; p.style.top = (l.y + laneH * 0.55) + "px";
    later(() => p.remove(), 900);
  }
  function boost(pid, pts) {
    const l = !dead && lanes.get(pid); if (!l) return;
    l.boostT = performance.now();
    l.li.classList.add("boost"); later(() => l.li.classList.remove("boost"), 1100);
    pop(l, "+" + Math.abs(num(pts)), "up");
    later(() => juice("notes", l.cv, { count: 14 }), calm() ? 0 : 320);   // burst mid-flight
    start();
  }
  function stumble(pid, delta) {
    const l = !dead && lanes.get(pid); if (!l) return;
    l.stumbleT = performance.now();
    pop(l, "-" + Math.abs(num(delta)), "down");
    puff(l);
    start();
  }
  function finish() {
    if (dead) return Promise.resolve();
    const now = performance.now();
    finishing = now;
    order.forEach((pid, rank) => { const l = lanes.get(pid); l.finishAt = now + rank * 140; l.boostT = l.finishAt; });
    start();
    const ms = calm() ? 200 : Math.min(3200, 1500 + order.length * 140);
    return new Promise(r => { root._done = r; later(r, ms); });
  }

  // ---- the loop ----
  function start() { if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    if (dead) return;
    if (!root.isConnected) { gone ||= now; if (now - gone > GONE_MS) return destroy(); raf = requestAnimationFrame(tick); return; }
    gone = 0;
    if (!W) measure();
    const dt = Math.min(0.1, (now - last) / 1000), still = calm();
    last = now;
    if (now - frameT > 1000 / FPS) { frameT = now; frame = (frame + 1) % 4; lanes.forEach(draw); }
    lanes.forEach(l => {
      if (finishing && now >= l.finishAt) l.tx = W + 120;
      const sinceBoost = now - l.boostT, boosting = sinceBoost < 900, k = finishing ? 3 : boosting ? 6 : 3.5;
      l.x += (l.tx - l.x) * (still ? 1 : 1 - Math.exp(-dt * k));
      l.y += (l.ty - l.y) * (still ? 1 : 1 - Math.exp(-dt * 8));
      if (Math.abs(l.tx - l.x) < 0.3) l.x = l.tx;
      if (Math.abs(l.ty - l.y) < 0.3) l.y = l.ty;
      const sinceStumble = now - l.stumbleT, stumbling = sinceStumble < 800;
      const t = now / 1000, bob = still ? 0 : Math.sin(t * 4 + l.phase) * Math.max(1, l.s);
      let rot = 0, knock = 0, sc = 1;
      if (stumbling && !still) { const q = sinceStumble / 800; rot = Math.sin(q * 26) * 16 * (1 - q); knock = -22 * Math.sin(Math.PI * q); }
      if (boosting && !still && sinceBoost >= 0) sc = 1 + 0.22 * Math.max(0, 1 - sinceBoost / 350);
      const left = l.x + knock, tr = `translate3d(${left.toFixed(1)}px,${bob.toFixed(1)}px,0) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
      if (tr !== l.transform) { l.rider.style.transform = tr; l.transform = tr; }
      const ly = `translate3d(0,${l.y.toFixed(1)}px,0)`;
      if (ly !== l.ly) { l.li.style.transform = ly; l.ly = ly; }
      const speed = Math.abs(l.tx - l.x), tOp = (boosting || finishing) && speed > 2 ? Math.min(1, speed / 50) : 0;
      if (tOp !== l.tOp) { l.trail.style.opacity = tOp.toFixed(2); l.tOp = tOp; }
      const flip = l.x > START + (W - START) * 0.62;
      if (flip !== l.flip) { l.tag.classList.toggle("flip", flip); l.flip = flip; }
    });
    raf = requestAnimationFrame(tick);
  }

  function destroy() {
    if (dead) return;
    dead = true; api.destroyed = true;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    ro?.disconnect();
    timers.forEach(clearTimeout); timers.clear();
    root._done?.();
    lanes.clear(); root.remove();
  }

  measure();
  const api = { el: root, destroyed: false, update, boost, stumble, finish, destroy };
  return api;
}

window.NDRace = { create };
})();
