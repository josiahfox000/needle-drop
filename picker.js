// Needle Drop picker: build your rider on your phone, then pick the instrument you fly on.
// NDPicker.open(container, { look, taken: { [inst]: ownerName }, onDone(look) }) -> { setTaken(taken) }
(function (root) {
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ROWS = [["skin", "Skin"], ["hair", "Hair"], ["hairColor", "Hair color"], ["outfit", "Outfit"], ["outfitColor", "Outfit color"], ["acc", "Accessory"]];
const calm = () => root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function open(container, { look, taken = {}, onDone }) {
  const S = root.NDSprites, N = S.INSTRUMENTS.length;
  let cur = S.normalizeLook(look), tk = taken || {}, done = false, frame = 0;

  container.innerHTML = `<div class="picker">
    <h2>Build your rider</h2>
    <div class="pk-stage"><canvas class="pk-big" role="img" aria-label="Your rider"></canvas></div>
    <div class="pk-rows">${ROWS.map(([k, label]) => `<div class="pk-row" data-part="${k}">
      <span class="pk-label">${label}</span>
      <button type="button" class="pk-arrow" data-dir="-1" aria-label="Previous ${label.toLowerCase()}">‹</button>
      <b class="pk-val" aria-live="polite"></b>
      <button type="button" class="pk-arrow" data-dir="1" aria-label="Next ${label.toLowerCase()}">›</button></div>`).join("")}</div>
    <div class="row center"><button type="button" id="shuffle" class="btn ghost">🎲 Shuffle</button></div>
    <h2>Pick your ride</h2>
    <div class="pk-grid">${S.INSTRUMENTS.map(i => `<button type="button" class="pk-inst" data-inst="${i.id}" aria-pressed="false">
      <canvas aria-hidden="true"></canvas><b>${esc(i.name)}</b><small></small></button>`).join("")}</div>
    <div class="pk-go"><button type="button" id="ready" class="btn big">Let's ride</button></div>
  </div>`;
  const $ = s => container.querySelector(s), big = $(".pk-big");
  const tiles = [...container.querySelectorAll(".pk-inst")];

  const allTaken = () => tiles.every(t => tk[t.dataset.inst] != null);   // more than 10 players: share
  const blocked = i => tk[i] != null && !allTaken();
  const firstFree = () => { for (let i = 0; i < N; i++) if (!blocked(i)) return i; return cur.inst; };

  function paint() {
    S.drawRider(big, cur, { frame, scale: 6 });
    for (const [k] of ROWS) $(`[data-part="${k}"] .pk-val`).textContent = S.PARTS[k][cur[k]];
    tiles.forEach(t => S.drawRider(t.querySelector("canvas"), { ...cur, inst: +t.dataset.inst }, { scale: 2 }));
    marks();
  }
  function marks() {   // taken / chosen state of the instrument grid
    if (blocked(cur.inst)) cur.inst = firstFree();
    tiles.forEach(t => {
      const i = +t.dataset.inst, who = tk[i], on = i === cur.inst;
      t.classList.toggle("on", on); t.setAttribute("aria-pressed", on);
      t.classList.toggle("taken", who != null);
      t.disabled = blocked(i);
      t.querySelector("small").textContent = who != null ? `Taken by ${who}` : on ? "Yours" : "";
    });
    S.drawRider(big, cur, { frame, scale: 6 });
  }

  container.querySelectorAll(".pk-arrow").forEach(b => b.addEventListener("click", () => {
    const k = b.closest(".pk-row").dataset.part, n = S.PARTS[k].length;
    cur = { ...cur, [k]: (cur[k] + +b.dataset.dir + n) % n }; paint();
  }));
  $("#shuffle").addEventListener("click", () => { cur = { ...S.randomLook(), inst: cur.inst }; paint(); });
  tiles.forEach(t => t.addEventListener("click", () => { if (!t.disabled) { cur = { ...cur, inst: +t.dataset.inst }; marks(); } }));
  $("#ready").addEventListener("click", () => {
    if (done) return; done = true; $("#ready").disabled = true;
    onDone?.(S.normalizeLook(cur));
  });

  paint();
  if (!calm()) {   // the rider bobs and the trail flickers; stops once the picker leaves the page
    const t = setInterval(() => {
      if (!big.isConnected || done) return clearInterval(t);
      frame = (frame + 1) % 4; S.drawRider(big, cur, { frame, scale: 6 });
    }, 180);
  }
  return { setTaken(next) { tk = next || {}; if (!done) marks(); } };
}

root.NDPicker = { open };
})(window);
