// Needle Drop party: pieces shared by the host and player screens.
{
const ND = window.ND;
const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
const QR = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";   // no I or O, so codes are easy to read off a TV

const loaded = {};
const loadScript = src => loaded[src] ||= new Promise((res, rej) => {
  const s = document.createElement("script");
  s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error("Couldn't load part of the game. Check your connection.")); };
  document.head.appendChild(s);
});

let relayP = null;
function relay() {   // Firebase loads only when a party starts, so solo play stays light
  return relayP ||= (async () => {
    await loadScript(FB + "firebase-app-compat.js");
    await Promise.all([loadScript(FB + "firebase-auth-compat.js"), loadScript(FB + "firebase-database-compat.js")]);
    const r = NDRelay.createRelay({ firebase: ND.CFG.firebase, emulator: ND.CFG.firebaseEmulator });
    await r.ready();
    return r;
  })().catch(e => { relayP = null; throw e; });
}

async function qrSvg(text) {
  await loadScript(QR);
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
const cleanCode = s => String(s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
const joinUrl = code => ND.REDIRECT + "#join=" + code;
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const configured = () => !!ND.CFG.firebase;
const notSetUp = () => ND.view(`<section class="panel center"><h2>Party mode isn't set up yet</h2>
  <p class="sub">It needs a free Firebase project connected to the game first.</p><a href="./" class="btn ghost">Back</a></section>`);

let lock = null;
async function stayAwake() {   // keep the TV device's screen on during a party
  try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => lock = null); } } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && ND.party?.hosting?.()) stayAwake(); });

ND.partyKit = { relay, qrSvg, newCode, cleanCode, joinUrl, ord, configured, notSetUp, stayAwake };
ND.party = ND.party || {};
}
