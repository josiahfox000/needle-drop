// Needle Drop party: the player's phone. It's only an answer pad: no sound, the host judges every guess.
{
const ND = window.ND, K = ND.partyKit, esc = ND.esc;
const { standings } = window.NDReferee;
let P = null;   // this phone's seat in the party

const saveKey = code => "nd_party_player_" + code;

async function join(code) {
  if (!K.configured()) return K.notSetUp();
  if (P?.code === code && P.pid) return draw(true);
  ND.view(`<section class="panel center"><p class="loading">Finding party ${esc(code)}…</p></section>`);
  let relay;
  try { relay = await K.relay(); } catch (e) { return ND.home(e.message); }
  if (!(await relay.roomExists(code).catch(() => false))) return ND.home(`Couldn't find party ${code}. Check the code on the TV.`);
  leave();
  P = { code, relay, pid: null, name: "", state: null, players: {}, mine: [], offs: [] };
  P.offs.push(relay.onPlayers(code, p => { P.players = p; P.picker?.setTaken(taken()); if (!seatLost()) update(); }));
  const saved = ND.store.get(saveKey(code));
  if (saved?.pid) {   // same phone coming back: take its seat straight away
    const players = await new Promise(res => { const off = relay.onPlayers(code, p => { off(); res(p); }); });
    if (players[saved.pid]?.uid === relay.uid()) return enter(saved.pid, saved.name);
  }
  nameForm(saved?.name || "");
}

function nameForm(name, msg) {
  ND.view(`<section class="panel center"><p class="kicker">Party ${esc(P.code)}</p><h2>What's your name?</h2>
    ${msg ? `<p class="note">${esc(msg)}</p>` : ""}
    <form id="jf" autocomplete="off"><input id="nick" maxlength="20" value="${esc(name)}" placeholder="Your name" aria-label="Your name" autocapitalize="words">
    <div class="row center"><button id="joinbtn" class="btn">Join</button></div></form></section>`);
  document.getElementById("jf").addEventListener("submit", async e => {
    e.preventDefault();
    const nick = document.getElementById("nick").value.trim().slice(0, 20);
    if (!nick) return;
    document.getElementById("joinbtn").disabled = true;
    let pid;
    try { pid = await P.relay.claim(P.code, nick); }
    catch { return nameForm(nick, "The host didn't answer. Is the party still open on the TV?"); }
    if (pid === "taken") return nameForm("", "That name's taken. Pick another.");
    pick(pid, nick);
  });
}

// ---------- build your rider (once per seat; a seat that has a rider already skips it) ----------
const LOOK_KEY = "nd_look";
function taken(pid = P.picking) {   // { inst: owner name } for everyone else's rider
  const t = {};
  for (const [id, p] of Object.entries(P.players)) if (id !== pid && Number.isInteger(p.look?.inst)) t[p.look.inst] ??= p.name;
  return t;
}
function pick(pid, nick) {
  if (P.players[pid]?.look) return enter(pid, nick);
  const S = window.NDSprites, saved = ND.store.get(LOOK_KEY);
  P.picking = pid;
  ND.view(`<section class="pick"><p class="kicker">Party ${esc(P.code)} · Hi ${esc(nick)}!</p><div id="picker"></div></section>`);
  P.picker = window.NDPicker.open(document.getElementById("picker"), {
    look: saved ? S.normalizeLook(saved) : S.randomLook(), taken: taken(pid),
    async onDone(look) {
      P.picker = null; P.picking = null;
      ND.store.set(LOOK_KEY, look);
      try { await P.relay.setLook(P.code, pid, look); } catch {}
      enter(pid, nick);
    }
  });
}

function enter(pid, name) {
  Object.assign(P, { pid, name });
  ND.store.set(saveKey(P.code), { pid, name });
  P.relay.setOnline(P.code, pid);
  P.offs.push(P.relay.onState(P.code, s => {
    const was = P.state; P.state = s;
    const changed = !was || !s || was.phase !== s.phase || was.song !== s.song;
    changed ? draw() : update();
  }));
  P.offs.push(P.relay.onFeed(P.code, (k, f) => {
    if (f.pid !== P.pid) return;
    P.mine.push(f); update();
    document.querySelector(".field")?.classList.remove("shake");
    requestAnimationFrame(() => document.querySelector(".field")?.classList.add("shake"));
  }));
  draw();
}
// Someone took this seat over on another phone (we were offline): go back to picking a name.
function seatLost() {
  if (!P?.pid || !P.players[P.pid] || P.players[P.pid].uid === P.relay.uid()) return false;
  const name = P.name;
  P.relay.stopOnline(P.code, P.pid);
  ND.store.del(saveKey(P.code));
  P.offs.splice(1).forEach(off => off());   // keep only the players listener
  Object.assign(P, { pid: null, state: null, mine: [] });
  nameForm("", `Someone else is playing as ${name}. Pick a name to keep playing.`);
  return true;
}
function leave() { P?.offs.forEach(off => off()); P = null; }

// ---------- screens ----------
const me = () => P.players[P.pid] || {};
const rank = () => standings(P.players).find(r => r.pid === P.pid);
// Your rider as the host has it (it may move you to a free instrument); random until the phone has written one.
const myLook = () => { const S = window.NDSprites, l = me().look; return l ? S.normalizeLook(l) : S.randomLook(P.pid); };
function drawMe() {
  const c = document.getElementById("myrider"); if (!c) return;
  const l = myLook(), key = JSON.stringify(l);
  if (c.dataset.look === key) return;
  window.NDSprites.drawRider(c, l, { scale: 2 });
  c.dataset.look = key; c.dataset.inst = l.inst;
}
function header() {
  const r = rank();
  queueMicrotask(drawMe);   // runs right after the screen is in the page
  return `<div class="who"><div class="me"><canvas id="myrider" class="rider" role="img" aria-label="Your rider"></canvas><b>${esc(P.name)}</b></div><span><span id="score">${me().score ?? 0}</span> pts · <span id="rank">${r ? K.ord(r.place) : ""}</span></span></div>`;
}
function draw() {
  const s = P.state || { phase: "lobby" };
  if (s.phase === "won" || s.phase === "revealed") return result(s);
  if (s.phase === "podium") return finalPlace();
  const live = s.phase === "playing";
  ND.view(`<section class="pad"><p class="kicker">Party ${esc(P.code)}${live ? ` · Song ${s.song + 1} / ${s.total}` : ""}</p>${header()}
    <form id="gf" class="guess" autocomplete="off">
      <label class="field ${live ? "" : "locked"}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input id="g" type="text" maxlength="80" placeholder="Name that song" aria-label="Song title" enterkeyhint="go" autocapitalize="off" autocorrect="off" spellcheck="false" ${live ? "" : "disabled"}>
        <button class="go" aria-label="Guess" ${live ? "" : "disabled"}>→</button></label>
    </form>
    <p class="status">${live ? "Type the title as fast as you can. Wrong guesses cost 25." : "Waiting for the host to start."}</p>
    <ul id="mywrong" class="tries">${wrongs()}</ul></section>`, !live || s.stage === 0);
  document.getElementById("gf").addEventListener("submit", e => {
    e.preventDefault();
    const box = document.getElementById("g"), v = box.value.trim();
    if (!v || P.state?.phase !== "playing") return;
    box.value = "";
    P.relay.guess(P.code, P.state.song, P.pid, v).catch(() => {});   // refused if the song just ended: fine
  });
}
const wrongs = () => P.mine.filter(f => f.song === P.state?.song).map(f => `<li>✕ ${esc(f.text)} (${f.delta})</li>`).join("");

function result(s) {
  const w = s.winner, mine = w?.pid === P.pid, a = s.answer || {};
  ND.view(`<section class="pad"><p class="kicker">Party ${esc(P.code)} · Song ${s.song + 1} / ${s.total}</p>${header()}
    <div class="result reveal ${mine ? "win" : "lose"}">
      ${mine ? `<div class="loop-stage"><div class="loop-rider"><div class="loop-bob"><div id="myloop" class="loop-frames"></div></div></div></div>` : ""}
      <p class="verdict ${w && !mine ? "juice-other" : ""}">${mine ? `You got it! +${w.pts}` : w ? `${esc(w.name)} got it` : "Nobody got it"}</p>
      ${mine ? `<div class="art-wrap"><span class="ring"></span>${Array.from({ length: 10 }, (_, i) => `<span class="spark" style="--a:${i * 36}deg;--d:${(i % 3) * 60}ms"></span>`).join("")}${a.art ? `<img class="art" src="${esc(a.art)}" alt="">` : ""}</div>` : ""}
      <h2>${esc(a.title)}</h2><p class="sub">${esc(a.artist)}</p>
      <p class="status">Next song when the host is ready.</p>
    </div></section>`);
  // Juice: your own win gets the flash, notes, jingle and your rider looping; someone else's gets a quiet little burst.
  // Only once per song, so a redraw (won → revealed, rejoin) doesn't replay it. Kept per party on the phone: a reload too.
  try {
    const J = window.NDJuice, S = window.NDSprites, ck = "nd_cheer_" + P.code, tag = `${P.pid}:${s.song}`, first = w && ND.store.get(ck) !== tag;
    if (w) ND.store.set(ck, tag);
    if (mine && S) {
      const look = S.normalizeLook(P.players[P.pid]?.look || S.randomLook(P.pid));
      document.getElementById("myloop")?.append(...[0, 1, 2, 3].map(frame => S.riderCanvas(look, { scale: 6, frame })));
    }
    if (!first || !J) return;
    if (mine) {
      J.flash();
      J.jingle("win", { pitch: 1 + (w.pts || 0) / 200 });
      const from = document.querySelector(".pad .art-wrap img") ? ".pad .art-wrap" : ".loop-stage";
      setTimeout(() => { const el = document.querySelector(from); if (el) J.notes(el, { count: 22 }); }, 150);
    } else J.notes(document.querySelector(".pad .verdict"), { count: 6 });
  } catch {}
}
function finalPlace() {
  const r = rank();
  ND.view(`<section class="pad center"><p class="kicker">Party ${esc(P.code)} · Final</p>
    <p class="place">${r ? K.ord(r.place) : "–"}</p><h2>${esc(P.name)}</h2><p class="sub">${me().score ?? 0} points</p>
    <a href="./" class="btn ghost">Done</a></section>`);
}
function update() {   // refresh numbers without redrawing (keeps what they're typing)
  if (!P?.pid) return;
  drawMe();
  const sc = document.getElementById("score"); if (sc) sc.textContent = me().score ?? 0;
  const rk = document.getElementById("rank"), r = rank(); if (rk) rk.textContent = r ? K.ord(r.place) : "";
  const mw = document.getElementById("mywrong"); if (mw) mw.innerHTML = wrongs();
  if (P.state?.phase === "podium") finalPlace();
}

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && P?.pid) P.relay.setOnline(P.code, P.pid); });
Object.assign(ND.party, { join });
}
