// Needle Drop party referee: the game rules, run on the host. No DOM, no network.
// Browser: window.NDReferee. Node tests: module.exports.
(function (root) {

// songs: [{title}], stages: clip seconds, points: points per stage, penalty: points lost per wrong guess
function createReferee({ songs, stages, points, penalty, isMatch }, saved) {
  const state = saved?.state ? { ...saved.state } : { phase: "lobby", song: 0, stage: 0, winner: null };
  let seen = new Set(saved?.seen || []);   // guess keys already judged for the current song
  const last = () => stages.length - 1;
  const fresh = song => { Object.assign(state, { phase: "playing", song, stage: 0, winner: null }); seen = new Set(); };

  return {
    state,
    start() { if (state.phase === "lobby") fresh(0); },
    skip() {
      if (state.phase !== "playing" || state.stage >= last()) return false;
      state.stage++; return true;
    },
    canReveal() { return state.phase === "playing" && state.stage === last(); },
    reveal() { if (this.canReveal()) { state.phase = "revealed"; state.winner = null; } },
    next() {
      if (state.phase !== "won" && state.phase !== "revealed") return;
      if (state.song + 1 < songs.length) fresh(state.song + 1); else state.phase = "podium";
    },
    judge({ key, pid, name, text, song }) {
      if (state.phase !== "playing" || song !== state.song || seen.has(key)) return { type: "ignored" };
      seen.add(key);
      if (isMatch(text, songs[state.song].title)) {
        const pts = points[state.stage];
        state.phase = "won"; state.winner = name == null ? { pid, pts } : { pid, name, pts };
        return { type: "win", pid, pts };
      }
      return { type: "wrong", pid, delta: -penalty };
    },
    snapshot() {
      return { songs: songs.map(s => ({ title: s.title })), stages, points, penalty, state: { ...state }, seen: [...seen] };
    }
  };
}

function restoreReferee(snap, { isMatch }) {
  return createReferee({ songs: snap.songs, stages: snap.stages, points: snap.points, penalty: snap.penalty, isMatch }, snap);
}

const key = n => String(n || "").trim().toLowerCase();

// Who gets a name: a new player, the offline owner's spot, or "taken" while the owner is online.
function resolveClaim(players, uid, name) {
  const want = key(name);
  for (const [pid, p] of Object.entries(players || {})) {
    if (key(p.name) !== want) continue;
    if (p.uid === uid) return { action: "same", pid };
    return p.online ? { action: "taken" } : { action: "reassign", pid };
  }
  return { action: "create", pid: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
}

// Highest score first, earlier joiners first on ties; tied scores share a place.
function standings(players) {
  const rows = Object.entries(players || {}).map(([pid, p]) => ({ pid, name: p.name, score: p.score || 0, joinedAt: p.joinedAt || 0 }))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  rows.forEach((r, i) => { r.place = i && r.score === rows[i - 1].score ? rows[i - 1].place : i + 1; });
  return rows;
}

// One rider per instrument: `wanted` if no earlier joiner rides it, else the lowest one nobody else rides.
// With every instrument taken (more than 10 players) duplicates are fine: keep `wanted`.
function assignInstrument(players, pid, wanted) {
  const all = Object.entries(players || {}).filter(([id]) => id !== pid);
  const me = players?.[pid] || {}, at = p => p.joinedAt || 0;
  const rides = p => Number.isInteger(p?.look?.inst) ? p.look.inst : null;
  const earlier = ([id, p]) => at(p) < at(me) || (at(p) === at(me) && id < pid);
  if (!all.some(e => earlier(e) && rides(e[1]) === wanted)) return wanted;
  const used = new Set(all.map(([, p]) => rides(p)));
  for (let i = 0; i < 10; i++) if (!used.has(i)) return i;
  return wanted;
}

const api = { createReferee, restoreReferee, resolveClaim, standings, assignInstrument };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NDReferee = api;
})(typeof window !== "undefined" ? window : globalThis);
