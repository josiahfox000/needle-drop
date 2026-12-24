# Rider Race Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pixel-art rider characters on flying instruments, picked on the phone, racing across the TV by score, plus much juicier "you got it" moments (party and solo).

**Architecture:** Static site, plain JS, no build. New UMD-ish browser globals in new files: `NDSprites` (sprites.js), `NDRace` (race.js), `NDPicker` (picker.js), `NDJuice` (juice.js). Sprites are pixel grids drawn in code to `<canvas>` with `image-rendering: pixelated`. Look travels via Firebase `rooms/C/players/$pid/look`, written by the player's own phone.

**Tech Stack:** vanilla JS, Canvas 2D, Web Audio (synth, no files), Firebase RTDB compat, node:test + Playwright + Firebase emulator.

**Spec:** docs/superpowers/specs/2026-12-24-rider-race-design.md

## Global Constraints
- Original art only. Cozy 16-bit RPG chibi style (big head, ~16×20 px body), music themed. No copying any existing game's characters.
- No new runtime dependencies, no image/audio files: everything drawn/synthesized in code.
- Files are loaded by index.html in this order (already wired, do not edit index.html): config, match, app, sprites, juice, referee, relay, party-common, picker, race, party-host, party-player. All new files have a working stub already.
- Never break: `npm test` (unit + e2e solo/spotify) and `npm run test:fb` (Firebase emulator suite) must stay green.
- Phones never play song clips. The only phone sound is the player's own win jingle.
- Smooth on a laptop casting to a TV: one requestAnimationFrame loop for the race, no per-frame DOM rebuilds.
- Respect `prefers-reduced-motion`: skip shake/flash, keep the result.

## Shared data contract (all tasks)
```js
// Look: everything needed to draw a rider. Stored at rooms/C/players/$pid/look and in localStorage "nd_look".
look = { skin: 0..5, hair: 0..5, hairColor: 0..7, outfit: 0..3, outfitColor: 0..7, acc: 0..5, inst: 0..9 }
NDSprites.PARTS = { skin: [...6 names], hair: [...6], hairColor: [...8], outfit: [...4], outfitColor: [...8], acc: [...6] }
NDSprites.INSTRUMENTS = [{ id: 0..9, name: "Electric guitar" | "Keytar" | "Trumpet" | "Saxophone" | "Drum kit" | "Violin" | "Grand piano" | "Harp" | "Tuba" | "Turntable" }]
NDSprites.randomLook(seed?: string) -> look          // seed → deterministic (used for players with no look)
NDSprites.normalizeLook(any) -> look                 // clamps/fills every field; never throws
NDSprites.riderGrid(look, frame: 0|1|2|3) -> string[][]  // rows of "#rrggbb" or "" (transparent); same size for every look
NDSprites.drawRider(canvas, look, { frame=0, scale=4, flip=false }) -> void  // sizes canvas, draws crisp
NDSprites.riderCanvas(look, opts) -> HTMLCanvasElement
NDJuice.jingle(kind: "win"|"bonk"|"fanfare", { pitch = 1 }) -> void   // Web Audio synth; safe if audio locked
NDJuice.notes(el: Element, { count = 14 }) -> void    // burst of pixel music notes from el's center, self-cleaning
NDJuice.flash(color = "#ffd23f") -> void              // full-screen flash; no-op with reduced motion
NDJuice.shake(el = document.body) -> void
NDJuice.rollNumber(el, from, to, ms = 700) -> void
NDRace.create(container: Element, { total: number }) -> race
race.update(players: { [pid]: { name, score, look?, online } }) -> void   // lanes added/removed, targets animate
race.boost(pid, pts) -> void      // rocket + notes + "+pts" pop over rider
race.stumble(pid, delta) -> void  // wobble + smoke + "-25"
race.finish() -> Promise<void>    // all riders fly past the flag
race.destroy() -> void
NDPicker.open(container, { look, taken: { [inst]: name }, onDone(look) }) -> { setTaken(taken) }
NDReferee.assignInstrument(players, pid, wanted) -> inst   // wanted if free (by players with earlier joinedAt), else lowest free; if none free, wanted
```

## Review Focus
1. A player with no `look` (old phone, mid-join) → rendered with `randomLook(pid)`, never crashes the TV.
2. Two players pick the same instrument at once → the later joiner gets the lowest free one, both phones show the right one.
3. 12 players on the TV → lanes shrink, names stay readable, no overlap with the side panel.
4. Score below zero / leader at 0 → riders sit at the start, no NaN positions.
5. Host reload mid-game → race redraws at the right positions without replaying boosts.

---

### Task 1: Sprites (agent "sprites")
**Files:** Modify stub `sprites.js`; Create `tests/sprites.test.mjs`, `tests/e2e/sprite-gallery.html` (dev page drawing every part/instrument).
**Produces:** NDSprites contract above. Module must also `module.exports` for node tests (riderGrid/normalizeLook/randomLook are canvas-free).
- [ ] Test: normalizeLook({}) fills all 7 fields in range; normalizeLook({inst: 99, skin: -3}) clamps; randomLook("abc") deep-equals randomLook("abc"); every PARTS list has the spec'd length; INSTRUMENTS.length === 10 with the 10 names above in order.
- [ ] Test: riderGrid returns the same width/height for 50 random looks × 4 frames; every cell is "" or /^#[0-9a-f]{6}$/; two looks differing only in hairColor differ in at least 8 cells; frames 0 and 2 differ (bob/trail animates).
- [ ] Run `node --test tests/sprites.test.mjs` → FAIL; implement; → PASS.
- [ ] Art: rider sits on the instrument flying right; 1px dark outline; trail pixels behind instrument that animate over 4 frames. Screenshot the gallery with Playwright (scale 2) to scratch and look at it; iterate until it looks good.
- [ ] Commit.

### Task 2: Race on the TV (agent "race")
**Files:** Modify stubs `race.js`, `race.css` (already linked); Modify `party-host.js` screens only: `lobby()`, `round()`, `answer()`, `podium()`, `live()`, and in `onGuess` call `race.boost/stumble` (do not touch `onClaim`). Create `tests/e2e/race.test.mjs` (stand-alone page via serve(), no Firebase).
**Consumes:** NDSprites (use stub until Task 1 lands; contract is fixed). **Produces:** NDRace contract.
- Layout: race track replaces the `#board` list in round/answer (keep an element with id `board` holding names + scores in text, the existing fb tests read `#board` text like "Sam-25"); lobby shows riders hovering at start under the player chips.
- Position x = clamp(score / L, 0, 1), L = max(60 × total, maxScore × 1.1). Lanes: up to 12, height = min(72px, track height / n).
- [ ] Tests: update() with 3 players creates 3 `.lane` elements; scores 0/–50 put riders at x≈0 (no NaN in style); after update with a new leader the lanes reorder by score within 1s; boost() adds a `.pop` with text "+80"; destroy() stops the rAF loop (no errors after).
- [ ] Run → FAIL; implement; → PASS; `npm run test:fb` still green.
- [ ] Commit.

### Task 3: Picker + look plumbing (agent "picker")
**Files:** Modify stubs `picker.js`, `picker.css`; Modify `party-player.js` (join flow, header rider; do not touch `result()`), `relay.js` (add `setLook(code, pid, look)`), `database.rules.json` (players/$pid/look writable by that player's uid, validated object with only the 7 number fields), `referee.js` (`assignInstrument`), `party-host.js` `onClaim` and a players listener step that fixes duplicate instruments via `relay.setLook`; update `tests/fb/party-helpers.mjs` `joinAs` to finish the picker (click `#ready`).
**Produces:** NDPicker, assignInstrument, relay.setLook.
- Flow: name → claim (as today) → picker screen (character: 6 parts with ‹ › and live preview; instrument grid of 10, taken ones greyed with owner name; Shuffle; button `#ready` "Let's ride") → pad. Rejoin with saved seat skips the picker. Look saved to localStorage `nd_look` and reused.
- [ ] Tests: referee assignInstrument cases (free → wanted; taken by earlier joiner → lowest free; all 10 taken → wanted). Rules: player can write own look, not someone else's; extra field rejected. fb e2e: two phones both pick inst 0 → after join one of them shows inst ≠ 0 in Firebase; pad header contains a `canvas.rider`.
- [ ] Run → FAIL; implement; → PASS; full `npm run test:fb` green.
- [ ] Commit.

### Task 4: Juice (agent "juice")
**Files:** Modify stubs `juice.js`, `juice.css`; Modify `app.js` solo win/wrong moments (+ streak counter "🔥 3 in a row" on back-to-back right answers) and `party-player.js` `result()` only (own win: flash + notes + jingle + your rider doing a loop via NDSprites.riderCanvas). Create `tests/e2e/juice.test.mjs`.
**Produces:** NDJuice contract.
- Jingle "win": bright 4–6 note arpeggio, pitch param scales it (host passes 1 + points/200). "bonk": short low blip. "fanfare": podium.
- [ ] Tests: solo e2e right answer creates `.note` particles that are removed within 2s; streak shows "2 in a row" after two right answers in a row; jingle() with no AudioContext permission doesn't throw; reduced-motion (emulateMedia) → no `.flash` element.
- [ ] Run → FAIL; implement; → PASS; `npm test` green.
- [ ] Commit.

### Task 5: QA + polish (agent "qa", runs after 1–4 land)
**Files:** tests only, plus small fixes anywhere with a failing test first.
- [ ] Full party e2e with 3 phones: join with picker, play, right/wrong, podium; screenshots of TV lobby/round/win/podium and phone picker/pad/win at 1280×720 and iPhone 13 to scratch; check Review Focus 1–5 each with a test.
- [ ] Both suites green. Report screenshots paths and anything ugly.
