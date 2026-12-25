// Needle Drop: guess the song from a split second.
// Plain script, no build step. Views render into #app.
{
const CFG = window.NEEDLE_CONFIG || {};
const N = CFG.songsPerGame || 10;
const COUNTRY = CFG.country || "US";
const STAGES = [0.5, 1, 2, 4, 8, 16];          // clip length in seconds per try
const POINTS = [100, 80, 60, 40, 20, 10];      // points for a correct guess at each try
const MAXS = STAGES[STAGES.length - 1];
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, "");
const app = document.getElementById("app");
const player = document.getElementById("player");

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

const RECORD = `<svg class="rec" viewBox="0 0 200 200" aria-hidden="true">
  <circle cx="100" cy="100" r="99" fill="#050507" stroke="#2c2c36" stroke-width="1.5"/>
  ${[92, 84, 77, 70, 63, 56, 49].map(r => `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#25253a" stroke-width="1.2"/>`).join("")}
  <path d="M100 6 A94 94 0 0 1 188 70" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="10"/>
  <circle cx="100" cy="100" r="38" fill="var(--sun)"/>
  <circle cx="100" cy="100" r="4" fill="var(--bg)"/>
</svg>`;

// ---------- text matching (match.js) ----------
const { norm, close, isMatch } = window.NDMatch;

// ---------- iTunes (JSONP, since Apple's search does not allow browser fetch) ----------
let jn = 0;
function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = "__nd" + (++jn), s = document.createElement("script");
    const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    const t = setTimeout(() => { done(); rej(new Error("timeout")); }, 12000);
    window[cb] = d => { done(); res(d); };
    s.onerror = () => { done(); rej(new Error("blocked")); };
    s.src = url + (url.includes("?") ? "&" : "?") + "callback=" + cb;
    document.head.appendChild(s);
  });
}
async function itunes(url) {
  try { return await jsonp(url); }
  catch { await sleep(20000); return jsonp(url); }   // Apple allows ~20 lookups a minute; wait and retry once
}
async function findSong(song) {
  const term = song.raw || `${song.artist} ${song.title}`;
  const d = await itunes(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=10&country=${COUNTRY}`);
  const rs = (d.results || []).filter(r => r.previewUrl && r.trackId);
  if (!rs.length) return null;
  if (song.raw) return rs[0];
  const nt = norm(song.title), na = norm(song.artist);
  const score = r => (norm(r.trackName) === nt ? 4 : close(norm(r.trackName), nt) ? 2 : 0)
    + (norm(r.artistName).includes(na) || na.includes(norm(r.artistName)) ? 3 : 0)
    + (/live|karaoke|tribute|cover|instrumental/i.test(r.trackName + r.collectionName) ? -2 : 0)
    + (r.trackExplicitness === "explicit" ? 0.5 : 0);
  const best = rs.map(r => [score(r), r]).sort((a, b) => b[0] - a[0])[0];
  return best[0] >= 5 ? best[1] : null;
}

// ---------- share codes ----------
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))));
const gameUrl = code => `${REDIRECT}#g=${code}`;

// ---------- Spotify (PKCE login, no secret) ----------
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function spotifyLogin() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  store.set("nd_pkce", verifier);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const p = new URLSearchParams({
    client_id: CFG.spotifyClientId, response_type: "code", redirect_uri: REDIRECT,
    code_challenge_method: "S256", code_challenge: challenge,
    scope: "playlist-read-private playlist-read-collaborative"
  });
  location.href = "https://accounts.spotify.com/authorize?" + p;
}
async function finishLogin(code) {
  const body = new URLSearchParams({
    client_id: CFG.spotifyClientId, grant_type: "authorization_code", code,
    redirect_uri: REDIRECT, code_verifier: store.get("nd_pkce", "")
  });
  const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error_description || d.error || "Spotify login failed");
  store.set("nd_token", { t: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 });
  store.del("nd_pkce");
}
function token() { const t = store.get("nd_token"); return t && t.exp > Date.now() ? t.t : null; }
async function sp(path) {
  const url = path.startsWith("http") ? path : "https://api.spotify.com/v1" + path;
  const r = await fetch(url, { headers: { Authorization: "Bearer " + token() } });
  if (r.status === 401) { store.del("nd_token"); throw new Error("login"); }
  if (!r.ok) { const e = new Error("Spotify said " + r.status); e.status = r.status; throw e; }
  return r.json();
}
async function playlistSongs(id) {
  let next = `/playlists/${id}/items?limit=100`, rows = [];
  try { while (next) { const d = await sp(next); rows.push(...d.items); next = d.next; } }
  catch (e) {
    if (e.message === "login") throw e;
    rows = []; next = `/playlists/${id}/tracks?limit=100`;   // older endpoint name
    while (next) { const d = await sp(next); rows.push(...d.items); next = d.next; }
  }
  return rows.map(r => r.item || r.track).filter(t => t && t.type === "track" && t.name && t.artists?.length)
    .map(t => ({ title: t.name, artist: t.artists[0].name }));
}

// ---------- views ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// enter = fade and rise each block in, one after another
function view(html, enter = true) {
  app.innerHTML = html; window.scrollTo(0, 0);
  if (enter) app.firstElementChild?.classList.add("enter");
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function home(msg) {
  const hasSpotify = !!CFG.spotifyClientId;
  view(`<section class="hero">
    <div class="hero-art">${RECORD}</div>
    <div class="hero-copy">
      <h1>Name that song from half a second.</h1>
      <p>Pick one of your playlists, get a link, text it to friends. Everyone gets the same ${N} songs, and the fewer seconds you need, the more points you get.</p>
      ${msg ? `<p class="note">${esc(msg)}</p>` : ""}
      <div class="row">
        ${hasSpotify ? `<button id="sp" class="btn">Pick a Spotify playlist</button>` : ""}
        <button id="paste" class="btn ${hasSpotify ? "ghost" : ""}">Paste songs instead</button>
      </div>
      <div class="party-row">
        <button id="party" class="btn ghost">Party mode</button>
        <form id="joinf" class="joinf"><input id="joincode" maxlength="4" placeholder="Room code" aria-label="Room code" autocapitalize="characters" autocomplete="off"><button class="btn ghost">Join</button></form>
      </div>
    </div>
  </section>
  <section class="how">
    <div><b>1</b><p>Hear a half-second clip.</p></div>
    <div><b>2</b><p>Type the title, or skip to hear more.</p></div>
    <div><b>3</b><p>Clips grow: 0.5s, 1s, 2s, 4s, 8s, 16s.</p></div>
    <div><b>4</b><p>Copy your score and send it to the group.</p></div>
  </section>`);
  document.getElementById("sp")?.addEventListener("click", () => token() ? pickPlaylist() : spotifyLogin().catch(e => home(e.message)));
  document.getElementById("paste").addEventListener("click", () => pasteView());
  document.getElementById("party").addEventListener("click", () => ND.party?.hostSetup ? ND.party.hostSetup() : null);
  document.getElementById("joinf").addEventListener("submit", e => {
    e.preventDefault();
    const c = document.getElementById("joincode").value.toUpperCase().replace(/[^A-Z]/g, "");
    if (c.length === 4) location.hash = "#join=" + c;
  });
}

async function pickPlaylist(next = build) {   // next(name, songs) gets the picked songs
  view(`<section class="panel"><h2>Your playlists</h2><p class="loading">Getting your playlists…</p></section>`);
  try {
    const me = await sp("/me");
    let page = "/me/playlists?limit=50", lists = [];
    while (page && lists.length < 300) { const d = await sp(page); lists.push(...d.items.filter(Boolean)); page = d.next; }
    const mine = p => p.owner?.id === me.id || p.collaborative;
    lists.sort((a, b) => mine(b) - mine(a));
    view(`<section class="panel"><h2>Pick a playlist</h2>
      <p class="sub">Spotify only lets this game read playlists you made. To use one you follow, copy its songs into a playlist of your own first.</p>
      <input id="filter" type="search" placeholder="Search your playlists" autocomplete="off">
      <ul class="lists">${lists.map((p, i) => `<li><button data-i="${i}" class="pl ${mine(p) ? "" : "dim"}">
        ${p.images?.[0]?.url ? `<img src="${esc(p.images[0].url)}" alt="">` : `<span class="noimg"></span>`}
        <span><b>${esc(p.name)}</b><small>${mine(p) ? "Yours" : "Followed, may not load"}</small></span></button></li>`).join("")}</ul></section>`);
    app.querySelectorAll(".pl").forEach(b => b.addEventListener("click", async () => {
      const p = lists[b.dataset.i];
      view(`<section class="panel"><h2>${esc(p.name)}</h2><p class="loading">Reading songs…</p></section>`);
      try {
        const songs = await playlistSongs(p.id);
        if (songs.length < 3) return home("That playlist didn't give back enough songs. Try one you made yourself.");
        next(p.name, songs);
      } catch (e) {
        if (e.message === "login") return spotifyLogin();
        home(e.status === 403 ? "Spotify wouldn't share that playlist's songs. Try one you made yourself, or paste the songs in." : "Couldn't read that playlist: " + e.message);
      }
    }));
    const f = document.getElementById("filter");
    f.addEventListener("input", () => {
      const q = f.value.toLowerCase();
      app.querySelectorAll(".lists li").forEach((li, i) => li.hidden = !lists[i].name.toLowerCase().includes(q));
    });
  } catch (e) {
    if (e.message === "login") return spotifyLogin();
    home("Spotify trouble: " + e.message + ". You can paste songs instead.");
  }
}

function pasteView(next = build) {
  view(`<section class="panel"><h2>Paste your songs</h2>
    <p class="sub">One song per line, like <i>Mr. Brightside - The Killers</i>. Paste at least ${N}; more is better, since a few may not be found.</p>
    <label for="pname">Game name</label><input id="pname" type="text" placeholder="Road trip bangers" maxlength="60">
    <label for="plist">Songs</label><textarea id="plist" rows="12" placeholder="Mr. Brightside - The Killers&#10;September - Earth, Wind &amp; Fire"></textarea>
    <div class="row"><button id="go" class="btn">Make the game</button><a href="./" class="btn ghost">Back</a></div></section>`);
  document.getElementById("go").addEventListener("click", () => {
    const lines = document.getElementById("plist").value.split(/\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length < 3) return alertIn("Paste at least 3 songs.");
    next(document.getElementById("pname").value.trim() || "Mixtape", lines.map(raw => ({ raw })));
  });
}
function alertIn(t) { let n = app.querySelector(".note"); if (!n) { n = document.createElement("p"); n.className = "note"; app.querySelector(".panel").prepend(n); } n.textContent = t; }

// Look songs up on Apple, a few a minute. onProgress(foundCount) may return false to stop early.
// list = playlist name: songs this device already used from it go to the back of the line.
async function findClips(songs, n, onProgress = () => {}, list = "") {
  const { songKey, order, remember } = window.NDPlayed, history = store.get("nd_played") || {};
  const pool = order(songs, history[list.toLowerCase().replace(/\s+/g, " ").trim()]).slice(0, n + 8), found = [], seen = new Set(), used = [];
  for (let i = 0; i < pool.length && found.length < n; i++) {
    if (i) await sleep(3100);
    try { const r = await findSong(pool[i]); if (r && !seen.has(r.trackId)) { seen.add(r.trackId); found.push(r); used.push(songKey(pool[i])); } } catch {}
    if (onProgress(found.length) === false) return null;
  }
  if (list && found.length) store.set("nd_played", remember(history, list, used, songs.length));
  return found;
}
async function build(name, songs) {
  view(`<section class="panel center"><div class="spin-wrap spinning">${RECORD}</div>
    <h2>Finding song clips</h2><p class="sub">Apple only lets us look up a few songs a minute, so this takes about half a minute.</p>
    <div class="bar"><i id="pb"></i></div><p id="pt" class="sub">0 of ${N}</p></section>`);
  const tracks = await findClips(songs, N, count => {
    const pb = document.getElementById("pb"); if (!pb) return false;   // they left this screen
    pb.style.width = (count / N * 100) + "%";
    document.getElementById("pt").textContent = `${count} of ${N}`;
  }, name);
  if (!tracks) return;
  const found = tracks.map(t => t.trackId);
  if (found.length < 3) return home("Couldn't find enough of those songs on Apple. Try another playlist.");
  shareView(enc({ n: name, i: found, c: COUNTRY }), name, found.length);
}

function shareView(code, name, count) {
  const url = gameUrl(code);
  view(`<section class="panel center"><div class="hero-art small">${RECORD}</div>
    <h2>${esc(name)} is ready</h2><p class="sub">${count} songs. Send this link to your friends, then play it yourself.</p>
    <input id="link" type="text" readonly value="${esc(url)}">
    <div class="row center">
      <button id="copy" class="btn">Copy link</button>
      <a class="btn ghost" href="sms:&body=${encodeURIComponent(`Beat my score on Needle Drop: ${name} ${url}`)}">Text it</a>
      <a class="btn ghost" href="#g=${code}">Play now</a>
    </div></section>`);
  document.getElementById("copy").addEventListener("click", e => copy(url, e.target));
}
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied!"; }
  catch { const l = document.getElementById("link"); if (l) { l.select(); } btn.textContent = "Select and copy"; }
  setTimeout(() => btn.textContent = btn.dataset.label || "Copy link", 1800);
}

// ---------- the game ----------
// Audio: Web Audio plays exact clip lengths with no start delay, from a song loaded ahead of time.
// If Apple's file can't be loaded that way, fall back to the <audio> tag, stopped by watching its position.
let G = null, ctx = null, src = null, raf = 0, safety = 0, playId = 0;
const bufs = {};
function initAudio() {
  try { if ("audioSession" in navigator) navigator.audioSession.type = "playback"; } catch {}  // play even with the iPhone ringer off
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); } catch { ctx = null; }
}
function loadBuf(url) {
  if (!ctx || !url) return Promise.resolve(null);
  return bufs[url] ||= fetch(url).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
    .then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej))).catch(() => null);
}
const spinning = on => document.querySelector(".spin-wrap")?.classList.toggle("spinning", on);
function stop() {
  playId++;
  cancelAnimationFrame(raf); clearTimeout(safety);
  try { src?.stop(); } catch {}
  src = null; limit = 0; player.pause(); spinning(false); head(0);
}
// Guard: the <audio> tag may only make sound while a clip asked for it, and only up to that clip's length.
let limit = 0;   // 0 = not allowed to play, Infinity = whole song, else seconds
const guard = () => { if (!player.paused && (!limit || player.currentTime > limit + 0.15)) { player.pause(); if (limit) stop(); } };
player.addEventListener("playing", guard);
player.addEventListener("timeupdate", guard);
function head(sec) {   // moving playhead on the timeline while a clip plays
  const h = document.getElementById("head"); if (!h) return;
  h.style.transition = "none"; h.style.width = "0"; void h.offsetWidth;
  if (sec) { h.style.transition = `width ${sec}s linear`; h.style.width = (sec / MAXS * 100) + "%"; }
}
let audioMode = "";
const waitFor = (el, ev, ms) => new Promise(r => { const t = setTimeout(r, ms); el.addEventListener(ev, () => { clearTimeout(t); r(); }, { once: true }); });
async function seekToStart() {
  if (player.readyState < 1) await waitFor(player, "loadedmetadata", 5000);
  if (player.currentTime > 0.01) { const s = waitFor(player, "seeked", 2000); player.currentTime = 0; await s; }
}
// sec = clip length in seconds; Infinity = play the whole preview on repeat
const currentUrl = () => G?.songs[G.idx]?.previewUrl;
async function playClip(sec, delay = 0, url = currentUrl()) {   // delay: seconds before the song starts (precise audio only)
  stop();
  const my = playId, full = !isFinite(sec);
  if (ctx?.state === "suspended") ctx.resume();
  const buf = await loadBuf(url);
  if (my !== playId) return;                       // something else started since
  if (buf) {
    audioMode = "precise";
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = full; src.connect(ctx.destination);
    src.onended = () => { if (my === playId) spinning(false); };
    const when = ctx.currentTime + delay;
    full ? src.start(when, 0) : src.start(when, 0, Math.min(sec, buf.duration));
    spinning(true); showMode();
    if (!full) delay ? safety = setTimeout(() => { if (my === playId) head(sec); }, delay * 1000) : head(sec);
    return;
  }
  audioMode = "basic"; showMode();
  if (url && !player.src.endsWith(url)) { player.src = url; player.load(); }
  player.loop = full;
  await seekToStart();
  if (my !== playId) return;
  limit = sec;
  try { await player.play(); } catch { return spinning(false); }
  if (my !== playId) return player.pause();
  if (player.currentTime > 0.3) {                  // the phone ignored the rewind: rewind again
    player.pause(); await seekToStart();
    if (my !== playId) return;
    try { await player.play(); } catch { return spinning(false); }
  }
  spinning(true);
  if (full) return;
  head(sec);
  const tick = () => {
    if (my !== playId) return;
    if (player.currentTime >= sec || player.ended) return stop();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  safety = setTimeout(() => { if (my === playId) stop(); }, sec * 1000 + 2500);
}
function showMode() { const m = document.getElementById("mode"); if (m) m.textContent = audioMode === "precise" ? "Precise audio" : "Basic audio"; }
function chime() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [[784, 0], [1175, 0.11], [1568, 0.22]].forEach(([f, d]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.3, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5);
    o.connect(g).connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.55);
  });
}

async function startGame(code) {
  let g;
  try { g = dec(code); if (!g.i?.length) throw 0; } catch { return home("That game link looks broken. Ask for it again."); }
  view(`<section class="panel center"><p class="loading">Loading the game…</p></section>`);
  let d;
  try { d = await itunes(`https://itunes.apple.com/lookup?id=${g.i.join(",")}&entity=song&country=${g.c || COUNTRY}`); }
  catch { return home("Couldn't reach Apple's music previews. Check your connection and open the link again."); }
  const byId = Object.fromEntries((d.results || []).filter(r => r.previewUrl).map(r => [r.trackId, r]));
  const songs = g.i.map(id => byId[id]).filter(Boolean);
  if (!songs.length) return home("None of this game's songs are available right now.");
  const past = store.get("nd_res_" + code);
  G = { code, name: g.n || "Mixtape", songs, idx: 0, stage: 0, tries: [], results: [], streak: 0 };
  view(`<section class="panel center start">
    <div class="spin-wrap big">${RECORD}</div>
    <h1>${esc(G.name)}</h1>
    <p class="sub">${songs.length} songs. Each clip starts at half a second. Guess early for more points.</p>
    ${past ? `<p class="note">You already scored ${past.score} on this one. Playing again won't change it.</p>` : ""}
    <button id="start" class="btn big">Tap to start</button></section>`);
  document.getElementById("start").addEventListener("click", () => {
    initAudio();
    // wake up iPhone audio with a silent blip, without starting the first song
    try { const b = ctx.createBuffer(1, 1, 22050), z = ctx.createBufferSource(); z.buffer = b; z.connect(ctx.destination); z.start(0); } catch {}
    player.src = songs[0].previewUrl; player.load();
    round();
  });
}

function round() {
  const s = G.songs[G.idx];
  G.stage = 0; G.tries = [];
  if (!player.src.endsWith(s.previewUrl)) { player.src = s.previewUrl; player.load(); }
  loadBuf(s.previewUrl); loadBuf(G.songs[G.idx + 1]?.previewUrl);   // load this song and the next ahead of time
  drawRound();
}
function drawRound(shake = false) {
  const first = G.stage === 0 && !G.tries.length, prevW = STAGES[Math.max(0, G.stage - 1)] / MAXS * 100;
  const total = G.results.reduce((a, r) => a + r.pts, 0);
  view(`<section class="game">
    <div class="meta"><span>Song ${G.idx + 1} / ${G.songs.length}</span><span class="pts">${total} pts</span></div>
    <div class="timeline" aria-hidden="true">
      <i id="fill" class="fill" style="width:${first ? STAGES[0] / MAXS * 100 : prevW}%"></i><i id="head" class="head"></i>
      ${STAGES.slice(0, -1).map(s => `<b style="left:${s / MAXS * 100}%"></b>`).join("")}
    </div>
    <p id="tl" class="tl-label" style="--x:${Math.max(4, Math.min(96, first ? 0 : prevW))}%">${STAGES[G.stage]}s</p>
    <div class="stage-row">
      <button id="play" class="spin-wrap big play" aria-label="Play ${STAGES[G.stage]} second clip">${RECORD}<span class="tri"></span></button>
    </div>
    <p class="hint">Tap the record · ${POINTS[G.stage]} points if you get it now</p>
    <form id="gf" class="guess" autocomplete="off">
      <label class="field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input id="g" type="text" placeholder="Name that song" aria-label="Song title" enterkeyhint="go" autocapitalize="off" autocorrect="off" spellcheck="false">
        <button class="go" aria-label="Guess">→</button></label>
      <button id="skip" type="button" class="btn ghost skip">${G.stage < STAGES.length - 1 ? `Skip +${STAGES[G.stage + 1] - STAGES[G.stage]}s` : "Give up"}</button>
    </form>
    <ul class="tries">${G.tries.map((t, i) => `<li class="${i === G.tries.length - 1 ? "new" : ""}">✕ ${esc(t)}</li>`).join("")}</ul>
    <p id="mode" class="mode">${audioMode === "precise" ? "Precise audio" : audioMode === "basic" ? "Basic audio" : ""}</p>
  </section>`, first);
  // slide the timeline fill and label out to the new clip length
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const w = STAGES[G.stage] / MAXS * 100;
    document.getElementById("fill").style.width = w + "%";
    document.getElementById("tl").style.setProperty("--x", Math.max(4, Math.min(96, w)) + "%");
  }));
  if (shake) document.querySelector(".field").classList.add("shake");
  document.getElementById("play").addEventListener("click", () => playClip(STAGES[G.stage]));
  document.getElementById("skip").addEventListener("click", () => miss(null));
  document.getElementById("gf").addEventListener("submit", e => {
    e.preventDefault();
    const v = document.getElementById("g").value.trim();
    if (!v) return;
    if (isMatch(v, G.songs[G.idx].trackName)) reveal(POINTS[G.stage]); else miss(v);
  });
}
// Juice (juice.js) is a bonus: never let it break the game.
const juice = (fn, ...a) => { try { window.NDJuice?.[fn]?.(...a); } catch {} };
function miss(guess) {
  stop();
  G.tries.push(guess || "skipped");
  if (G.stage >= STAGES.length - 1) return reveal(0);
  if (guess) juice("jingle", "bonk");
  G.stage++; drawRound(!!guess);
  playClip(STAGES[G.stage], guess ? 0.2 : 0);   // let the bonk finish before the next clip
}
function reveal(pts) {
  stop();
  const s = G.songs[G.idx], before = G.results.reduce((a, r) => a + r.pts, 0);
  G.results.push({ pts, stage: pts ? G.stage : -1 });
  G.streak = pts ? (G.streak || 0) + 1 : 0;   // songs right in a row; a miss or give-up resets it
  const art = (s.artworkUrl100 || "").replace("100x100", "400x400");
  view(`<section class="panel center reveal ${pts ? "win" : "lose"}">
    <p class="verdict">${pts ? `+${pts} points` : "Missed it"}</p>
    ${pts ? `<p class="tally">Total <b id="tally">${calm ? before + pts : before}</b></p>` : ""}
    ${G.streak >= 2 ? `<p class="streak">🔥 ${G.streak} in a row</p>` : ""}
    <div class="art-wrap">${pts ? `<span class="ring"></span>${Array.from({ length: 10 }, (_, i) => `<span class="spark" style="--a:${i * 36}deg;--d:${(i % 3) * 60}ms"></span>`).join("")}` : ""}
      ${art ? `<img class="art" src="${esc(art)}" alt="">` : `<div class="art-ph">${RECORD}</div>`}</div>
    <h2>${esc(s.trackName)}</h2><p class="sub">${esc(s.artistName)}</p>
    <div class="row center">
      <button id="hear" class="btn ghost">Pause</button>
      <button id="next" class="btn">${G.idx < G.songs.length - 1 ? "Next song" : "See score"}</button>
    </div>
    <a class="apple" href="${esc(s.trackViewUrl)}" target="_blank" rel="noopener">Listen on Apple Music</a></section>`);
  const hear = document.getElementById("hear");
  hear.addEventListener("click", () => {
    if (hear.textContent === "Pause") { stop(); hear.textContent = "Play"; }
    else { playClip(Infinity); hear.textContent = "Pause"; }
  });
  // play the song on repeat until Next. Start it during the tap itself, since iPhones block sound started later.
  if (pts) {   // the star-grab moment: jingle (higher for faster), flash, notes out of the album art, total rolls up
    window.NDJuice ? juice("jingle", "win", { pitch: 1 + pts / 200 }) : chime();
    juice("flash");
    juice("rollNumber", document.getElementById("tally"), before, before + pts, 900);
    const wrap = app.querySelector(".art-wrap");
    setTimeout(() => wrap.isConnected && juice("notes", wrap, { count: 18 }), 120);
  }
  playClip(Infinity, pts ? 0.5 : 0);
  document.getElementById("next").addEventListener("click", () => {
    stop();
    if (++G.idx < G.songs.length) round(); else finish();
  });
}
function finish() {
  const score = G.results.reduce((a, r) => a + r.pts, 0), max = G.songs.length * POINTS[0];
  const sq = G.results.map(r => r.stage < 0 ? "⬛" : r.stage === 0 ? "🟩" : r.stage <= 2 ? "🟨" : "🟧").join("");
  const key = "nd_res_" + G.code;
  if (!store.get(key)) store.set(key, { score, sq });
  const first = store.get(key);
  const text = `Needle Drop: ${G.name}\n${first.score}/${max}\n${first.sq}\n${gameUrl(G.code)}`;
  view(`<section class="panel center">
    <div class="hero-art small">${RECORD}</div>
    <p class="verdict">${G.name}</p>
    <h1 class="score"><span id="count">${calm ? score : 0}</span><small>/${max}</small></h1>
    <p class="squares">${[...sq].map((c, i) => `<span style="animation-delay:${400 + i * 90}ms">${c}</span>`).join("")}</p>
    <p class="sub">🟩 first clip · 🟨 1–2s · 🟧 4s+ · ⬛ missed</p>
    ${first.score !== score ? `<p class="note">Your first try (${first.score}) is the one that counts.</p>` : ""}
    <div class="row center">
      <button id="copyr" class="btn" data-label="Copy my score">Copy my score</button>
      <a class="btn ghost" href="sms:&body=${encodeURIComponent(text)}">Text it</a>
      <a class="btn ghost" href="./">Make a game</a>
    </div></section>`);
  document.getElementById("copyr").addEventListener("click", e => copy(text, e.target));
  if (!calm) {   // count the score up
    const el = document.getElementById("count"), t0 = performance.now(), dur = 1100;
    const step = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(score * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}

// ---------- routing ----------
async function route() {
  stop();
  const q = new URLSearchParams(location.search);
  if (q.get("code") || q.get("error")) {
    history.replaceState(null, "", REDIRECT);
    if (q.get("error")) return home("Spotify login was cancelled.");
    try {
      await finishLogin(q.get("code"));
      const intent = store.get("nd_intent"); store.del("nd_intent");
      if (intent === "party" && ND.party?.hostSetup) return ND.party.hostSetup(true);
      return pickPlaylist();
    }
    catch (e) { return home(e.message); }
  }
  const hp = location.hash.match(/^#host=([A-Z]{4})$/);
  if (hp && ND.party?.hostResume) return ND.party.hostResume(hp[1]);
  const jp = location.hash.match(/^#join=([A-Za-z]{4})$/);
  if (jp && ND.party?.join) return ND.party.join(jp[1].toUpperCase());
  const m = location.hash.match(/^#g=([\w-]+)/);
  if (m) return startGame(m[1]);
  home();
}
// Shared with Party mode (party-host.js, party-player.js)
const ND = window.ND = { CFG, STAGES, POINTS, MAXS, REDIRECT, esc, store, sleep, shuffle, RECORD, view, copy, isMatch,
  findClips, pickPlaylist, pasteView, spotifyLogin, token, initAudio, audioCtx: () => ctx, playClip, stop, chime, home, audioMode: () => audioMode, party: window.ND?.party };
addEventListener("hashchange", route);
addEventListener("DOMContentLoaded", route);
}
