// Needle Drop party: the host / TV side. The host is the referee: it keeps the answers and judges every guess.
{
const ND = window.ND, K = ND.partyKit, esc = ND.esc;
const { createReferee, restoreReferee, resolveClaim, standings } = window.NDReferee;
const PENALTY = 25, COUNTS = [10, 15, 20];
let H = null;   // the party this device is hosting

const saveKey = code => "nd_party_host_" + code;
function save() {
  if (!H) return;
  ND.store.set(saveKey(H.code), { name: H.name, count: H.count, pending: H.songs ? null : H.pending, songs: H.songs, ref: H.ref?.snapshot(), scores: H.scores });
}
// Run party events one at a time, in the order they arrive.
let queue = Promise.resolve();
const serial = fn => (...a) => { queue = queue.then(() => fn(...a)).catch(e => console.error(e)); };

// ---------- setup ----------
function hostSetup(fromSpotify) {
  if (!K.configured()) return K.notSetUp();
  if (fromSpotify) return ND.pickPlaylist(chooseCount);
  const sp = !!ND.CFG.spotifyClientId;
  ND.view(`<section class="panel center"><div class="hero-art small">${ND.RECORD}</div>
    <h2>Party mode</h2><p class="sub">Put this screen on the TV. Friends join on their phones and race to name each song.</p>
    <div class="row center">
      ${sp ? `<button id="sp" class="btn">Pick a Spotify playlist</button>` : ""}
      <button id="paste" class="btn ${sp ? "ghost" : ""}">Paste songs</button>
      <a href="./" class="btn ghost">Back</a>
    </div></section>`);
  document.getElementById("sp")?.addEventListener("click", () => {
    if (ND.token()) return ND.pickPlaylist(chooseCount);
    ND.store.set("nd_intent", "party"); ND.spotifyLogin();
  });
  document.getElementById("paste").addEventListener("click", () => ND.pasteView(chooseCount));
}

function chooseCount(name, songs) {
  ND.view(`<section class="panel center"><h2>How many songs?</h2>
    <p class="sub">${esc(name)} · ${songs.length} songs to pick from. A few may not be found.</p>
    <div class="row center">${COUNTS.map(n => `<button class="btn ${n === 10 ? "" : "ghost"}" data-count="${n}">${n}</button>`).join("")}</div></section>`);
  document.querySelectorAll("[data-count]").forEach(b => b.addEventListener("click", () => createParty(name, songs, +b.dataset.count)));
}

async function createParty(name, songs, count) {
  ND.view(`<section class="panel center"><p class="loading">Opening the party…</p></section>`);
  let relay, code;
  try {
    relay = await K.relay();
    for (let i = 0; i < 6 && !code; i++) {
      const c = K.newCode();
      try { await relay.createRoom(c, count); code = c; } catch (e) { if (e.message !== "exists") throw e; }
    }
    if (!code) throw new Error("Couldn't find a free room code. Try again.");
  } catch (e) { return ND.home(e.message); }
  relay.cleanupOldRooms();
  teardown();
  H = { code, relay, name, count, pending: songs, songs: null, ref: null, scores: {}, players: {}, fresh: {}, feed: [], found: 0, offs: [] };
  history.replaceState(null, "", "#host=" + code);
  save();
  listen();
  render();
  loadSongs();
}

async function loadSongs() {
  const me = H;
  const tracks = await ND.findClips(me.pending, me.count, n => { if (H !== me) return false; me.found = n; live(); }, me.name);
  if (!tracks || H !== me) return;
  if (tracks.length < 3) { me.loadError = "Couldn't find enough of those songs on Apple. Start a new party with another playlist."; return live(); }
  me.songs = tracks.map(t => ({ title: t.trackName, artist: t.artistName, url: t.previewUrl, art: (t.artworkUrl100 || "").replace("100x100", "400x400"), link: t.trackViewUrl }));
  me.ref = createReferee({ songs: me.songs, stages: ND.STAGES, points: ND.POINTS, penalty: PENALTY, isMatch: ND.isMatch });
  save(); live();
}

// ---------- resume after a reload ----------
async function hostResume(code) {
  if (H?.code === code) return render();
  if (!K.configured()) return K.notSetUp();
  const s = ND.store.get(saveKey(code));
  if (!s) return ND.view(`<section class="panel center"><h2>This party can't be resumed on this device</h2><a href="./" class="btn ghost">Back</a></section>`);
  ND.view(`<section class="panel center"><p class="loading">Reopening the party…</p></section>`);
  let relay;
  try { relay = await K.relay(); } catch (e) { return ND.home(e.message); }
  teardown();
  H = { code, relay, name: s.name, count: s.count, pending: s.pending, songs: s.songs, scores: s.scores || {}, players: {}, fresh: {}, feed: [], found: s.songs?.length || 0, offs: [],
    ref: s.ref ? restoreReferee(s.ref, { isMatch: ND.isMatch }) : null };
  listen();
  if (H.ref) pushState();   // phones catch up if the TV died between saving and telling them
  render();
  if (!H.songs && H.pending) loadSongs();
}

// ---------- live data ----------
function listen() {
  const { relay, code } = H;
  H.offs.push(relay.onPlayers(code, p => { H.players = p; for (const id in p) if (!(id in H.scores)) H.scores[id] = p[id].score || 0; fixInstruments(); live(); }));
  H.offs.push(relay.onClaims(code, serial(onClaim)));
  H.offs.push(relay.onFeed(code, (k, f) => { H.feed.unshift(f); H.feed.length = Math.min(H.feed.length, 30); live(true); }));
  watchGuesses();
}
let offGuesses = null, guessSong = -1;
function teardown() {   // stop listening to a previous party on this device
  if (!H) return;
  H.offs.forEach(off => off()); offGuesses?.(); offGuesses = null; guessSong = -1; H = null;
}
function watchGuesses() {   // listen to the current song's guesses only
  if (!H.ref || H.ref.state.phase === "lobby" || guessSong === H.ref.state.song) return;
  offGuesses?.();
  const song = guessSong = H.ref.state.song;
  offGuesses = H.relay.onGuesses(H.code, song, serial((k, g) => onGuess(k, g, song)));
}

// One rider per instrument: if two phones grabbed the same one, the later joiner moves to the lowest free one.
function fixInstruments() {
  const ps = Object.fromEntries(Object.entries(H.players).map(([id, p]) => [id, { ...p }]));
  const order = Object.keys(ps).filter(id => ps[id].look).sort((a, b) => (ps[a].joinedAt || 0) - (ps[b].joinedAt || 0) || (a < b ? -1 : 1));
  for (const id of order) {
    const inst = window.NDReferee.assignInstrument(ps, id, ps[id].look.inst);
    if (inst === ps[id].look.inst) continue;
    ps[id].look = { ...ps[id].look, inst };
    H.relay.setLook(H.code, id, ps[id].look).catch(() => {});
  }
}

async function onClaim(key, c) {
  const name = String(c.name).trim().slice(0, 20);
  const now = Date.now(), seats = Object.fromEntries(Object.entries(H.players).map(([id, p]) =>
    [id, { ...p, online: p.online || now - (H.fresh[id] || 0) < 15000 }]));
  const r = resolveClaim(seats, c.uid, name);
  if (r.action === "create" || r.action === "reassign") H.fresh[r.pid] = now;
  if (r.action === "create") {
    H.players[r.pid] = { name, uid: c.uid, online: false, score: 0, joinedAt: Date.now() };
    H.scores[r.pid] = 0; save();
    await H.relay.addPlayer(H.code, r.pid, { name, uid: c.uid });
  } else if (r.action === "reassign") {
    H.players[r.pid].uid = c.uid;
    await H.relay.setPlayerUid(H.code, r.pid, c.uid);
  }
  await H.relay.answerClaim(H.code, key, r.action === "taken" ? "taken" : r.pid);
}

async function onGuess(key, g, forSong) {
  if (!H?.ref || !g) return;
  const name = H.players[g.pid]?.name || "Someone";
  const res = H.ref.judge({ key, pid: g.pid, name, text: g.text, song: forSong });
  if (res.type === "ignored") return;
  if (res.type === "wrong") {
    H.scores[g.pid] = (H.scores[g.pid] || 0) + res.delta; save();
    raceNow()?.update(racePlayers()); raceNow()?.stumble(g.pid, res.delta); window.NDJuice.jingle("bonk");
    await H.relay.setScore(H.code, g.pid, H.scores[g.pid]);
    await H.relay.pushFeed(H.code, { pid: g.pid, name, text: String(g.text).slice(0, 80), delta: res.delta, song: forSong });
    return;
  }
  H.scores[g.pid] = (H.scores[g.pid] || 0) + res.pts; save();
  await H.relay.setScore(H.code, g.pid, H.scores[g.pid]);
  await pushState();
  render();
  raceNow()?.boost(g.pid, res.pts);
  window.NDJuice.jingle("win", { pitch: 1 + res.pts / 200 }); window.NDJuice.shake();
  ND.playClip(Infinity, 0.5, song().url);
}

const song = () => H.songs[H.ref.state.song];
function pushState() {
  const s = H.ref.state, done = s.phase === "won" || s.phase === "revealed";
  return H.relay.setState(H.code, { phase: s.phase, song: s.song, stage: s.stage, total: H.songs?.length || H.count,
    winner: s.phase === "won" ? s.winner : null,
    answer: done ? { title: song().title, artist: song().artist, art: song().art } : null });
}

// ---------- host actions ----------
function act(fn) { return () => { ND.stop(); fn(); save(); pushState(); watchGuesses(); render(); }; }
const begin = act(() => { ND.initAudio(); K.stayAwake(); H.ref.start(); });
const wake = fn => () => { ND.initAudio(); fn(); };
const skip = act(() => H.ref.skip());
const reveal = act(() => H.ref.reveal());
const next = act(() => H.ref.next());

// ---------- screens ----------
function joinBox(big) {
  return `<aside class="joinbox ${big ? "big" : ""}"><div id="qr" class="qr"></div>
    <div><small>Join on your phone</small><b id="roomcode">${esc(H.code)}</b><small class="url">${esc(K.joinUrl(H.code))}</small></div></aside>`;
}
function board() {
  const rows = standings(Object.fromEntries(Object.entries(H.players).map(([id, p]) => [id, { ...p, score: H.scores[id] ?? p.score }])));
  return rows.length ? rows.map(r => `<li class="${H.players[r.pid]?.online ? "" : "off"}"><span>${r.place}</span><b>${esc(r.name)}</b><i>${r.score}</i></li>`).join("")
    : `<li class="empty">Waiting for players…</li>`;
}
// The race: one instance kept across screen redraws (positions come from scores, so a reload redraws it in place).
let R = null;   // { h, total, box, race }
const lookOf = (pid, l) => l && typeof l === "object" ? NDSprites.normalizeLook(l) : NDSprites.randomLook(pid);
function racePlayers() {
  return Object.fromEntries(Object.entries(H.players).map(([id, p]) =>
    [id, { name: p.name, score: H.scores[id] ?? p.score, look: p.look, online: p.online, joinedAt: p.joinedAt }]));
}
const raceNow = () => R && R.h === H && !R.race.destroyed ? R.race : null;
function placeRace(where) {   // swap #race-slot for the race; "track" (rounds, holds #board) or "lobby"
  const slot = document.getElementById("race-slot"); if (!slot) return;
  const total = H.songs?.length || H.count;
  if (!raceNow() || R.total !== total) {
    R?.race.destroy();
    const box = document.createElement("div");
    R = { h: H, total, box, race: NDRace.create(box, { total }) };
  }
  R.box.className = "race-box " + where;
  if (where === "track") R.box.id = "board"; else R.box.removeAttribute("id");
  slot.replaceWith(R.box);
  raceSync();
}
function raceSync() {
  const r = raceNow(); if (!r) return;
  R.box.style.setProperty("--n", Math.max(1, Object.keys(H.players).length));
  r.update(racePlayers());
}
function feedHtml() {
  const s = H.ref?.state.song;
  return H.feed.filter(f => f.song === s).slice(0, 5).map((f, i) =>
    `<li class="${i === 0 && H.freshFeed ? "new" : ""}"><b>${esc(f.name)}</b> guessed <i>${esc(f.text)}</i> <span>✕ ${f.delta}</span></li>`).join("");
}
function loadMsg() {
  if (H.loadError) return esc(H.loadError);
  return H.songs ? `${H.songs.length} songs ready` : `Finding song clips… ${H.found} of ${H.count}`;
}

function render() {
  if (!H) return;
  const s = H.ref?.state, phase = s?.phase || "lobby";
  if (phase === "lobby") return lobby();
  if (phase === "podium") return podium();
  if (phase === "playing") return round();
  return answer();
}

function lobby() {
  ND.view(`<section class="tv">
    <div class="stage-col"><p class="kicker">Party mode</p><h1>${esc(H.name)}</h1>
      <p id="loadmsg" class="sub">${loadMsg()}</p>
      <ul id="board" class="chips">${board()}</ul>
      <div id="race-slot"></div>
      <div class="row"><button id="begin" class="btn big" disabled>Start game</button><a href="./" class="btn ghost">Leave</a></div>
      <p class="sub small">Starting also wakes up the sound, so tap it on the device that's playing to the TV.</p>
    </div>${joinBox(true)}</section>`);
  document.getElementById("begin").addEventListener("click", begin);
  placeRace("lobby");
  drawQr(); live();
}

function round() {
  const s = H.ref.state, last = s.stage >= ND.STAGES.length - 1, sec = ND.STAGES[s.stage];
  ND.view(`<section class="tv">
    <div class="stage-col">
      <div class="meta"><span>Song ${s.song + 1} / ${H.songs.length}</span><span class="pts">${ND.POINTS[s.stage]} pts up for grabs</span></div>
      <div class="timeline" aria-hidden="true"><i class="fill" style="width:${sec / ND.MAXS * 100}%"></i><i id="head" class="head"></i>
        ${ND.STAGES.slice(0, -1).map(x => `<b style="left:${x / ND.MAXS * 100}%"></b>`).join("")}</div>
      <p class="tl-label" style="--x:${Math.max(4, Math.min(96, sec / ND.MAXS * 100))}%">${sec}s</p>
      <div class="stage-row"><button id="play" class="spin-wrap big play" aria-label="Play ${sec} second clip">${ND.RECORD}<span class="tri"></span></button></div>
      <div class="row center">
        ${last ? `<button id="reveal" class="btn">Reveal</button>` : `<button id="skip" class="btn ghost">Skip +${ND.STAGES[s.stage + 1] - sec}s</button>`}
      </div>
    </div>
    <div class="side">${joinBox(false)}<ul id="feed" class="feed">${feedHtml()}</ul></div></section><div id="race-slot"></div>`, s.stage === 0);
  placeRace("track");
  document.getElementById("play").addEventListener("click", () => { ND.initAudio(); K.stayAwake(); ND.playClip(sec, 0, song().url); });
  document.getElementById("skip")?.addEventListener("click", wake(skip));
  document.getElementById("reveal")?.addEventListener("click", () => { ND.initAudio(); reveal(); ND.playClip(Infinity, 0, song().url); });
  drawQr();
}

function answer() {
  const s = H.ref.state, t = song(), w = s.phase === "won" ? s.winner : null;
  ND.view(`<section class="tv">
    <div class="stage-col center reveal ${w ? "win" : "lose"}">
      <p class="verdict big-verdict">${w ? `${esc(w.name)} got it! +${w.pts}` : "Nobody got it"}</p>
      <div class="art-wrap">${w ? `<span class="ring"></span>${Array.from({ length: 10 }, (_, i) => `<span class="spark" style="--a:${i * 36}deg;--d:${(i % 3) * 60}ms"></span>`).join("")}` : ""}
        ${t.art ? `<img class="art" src="${esc(t.art)}" alt="">` : `<div class="art-ph">${ND.RECORD}</div>`}</div>
      <h2>${esc(t.title)}</h2><p class="sub">${esc(t.artist)}</p>
      <div class="row center"><button id="pause" class="btn ghost">Pause</button>
        <button id="next" class="btn">${s.song < H.songs.length - 1 ? "Next song" : "Final scores"}</button></div>
    </div>
    <div class="side">${joinBox(false)}</div></section><div id="race-slot"></div>`);
  placeRace("track");
  const p = document.getElementById("pause");
  p.addEventListener("click", () => {
    if (p.textContent === "Pause") { ND.stop(); p.textContent = "Play"; } else { ND.initAudio(); ND.playClip(Infinity, 0, t.url); p.textContent = "Pause"; }
  });
  document.getElementById("next").addEventListener("click", wake(next));
  drawQr();
}

function podium() {
  ND.stop();
  const me = H, r = raceNow();
  if (r && R.box.isConnected && !me.flying) {   // everyone flies past the flag first
    me.flying = true; raceSync();
    return r.finish().then(() => { if (H === me && me.flying && H.ref?.state.phase === "podium") podium(); });
  }
  me.flying = false; r?.destroy();
  const rows = standings(Object.fromEntries(Object.entries(H.players).map(([id, p]) => [id, { ...p, score: H.scores[id] ?? p.score }])));
  const top = [rows.find(r => r.place === 2) || rows[1], rows[0], rows.find(r => r.place === 3) || rows[2]];
  ND.view(`<section class="panel center podium-wrap"><p class="kicker">${esc(H.name)}</p><h1>Final scores</h1>
    <div class="podium">${top.map((r, i) => r ? `<div class="step s${[2, 1, 3][i]}" data-pid="${esc(r.pid)}"><b>${esc(r.name)}</b><span>${r.score}</span><i>${K.ord(r.place)}</i>
      ${[2, 1, 3][i] === 1 ? Array.from({ length: 10 }, (_, j) => `<em class="spark" style="--a:${j * 36}deg;--d:${(j % 3) * 60}ms"></em>`).join("") : ""}</div>` : `<div class="step empty"></div>`).join("")}</div>
    <ol class="board final">${rows.map(r => `<li><span>${r.place}</span><b>${esc(r.name)}</b><i>${r.score}</i></li>`).join("")}</ol>
    <div class="row center"><a href="./" class="btn">New game</a></div></section>`);
  document.querySelectorAll(".podium .step[data-pid]").forEach(st => {
    const pid = st.dataset.pid, cv = NDSprites.riderCanvas(lookOf(pid, H.players[pid]?.look), { scale: st.classList.contains("s1") ? 4 : 3 });
    cv.classList.add("podium-rider"); st.prepend(cv);
  });
  window.NDJuice.jingle("fanfare");
}

// Update the live parts (scores, feed, loading) without redrawing the screen.
function live(fresh) {
  if (!H) return;
  H.freshFeed = !!fresh;
  const b = document.getElementById("board"); if (b?.classList.contains("chips")) b.innerHTML = board();
  raceSync();
  const f = document.getElementById("feed"); if (f) f.innerHTML = feedHtml();
  const l = document.getElementById("loadmsg"); if (l) l.textContent = loadMsg();
  const go = document.getElementById("begin");
  if (go) go.disabled = !(H.songs && Object.keys(H.players).length);
}
async function drawQr() {
  const box = document.getElementById("qr"); if (!box) return;
  try { box.innerHTML = H.qr ||= await K.qrSvg(K.joinUrl(H.code)); } catch { box.remove(); }
}

Object.assign(ND.party, { hostSetup, hostResume, hosting: () => !!H });
}
