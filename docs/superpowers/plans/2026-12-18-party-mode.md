# Party Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a live Party Mode to Needle Drop: a host device on the TV runs the music and referees, and players join on their phones and race to type the song title.

**Architecture:** Pure game rules live in `referee.js` (no DOM, no network) and run on the host. `relay.js` is a thin wrapper over Firebase Realtime Database plus Anonymous Auth. `party-host.js` and `party-player.js` are the screens. They reuse the solo helpers that `app.js` exposes as `window.ND`. Answers stay on the host and are written to the database only at the win or reveal moment.

**Tech Stack:** Plain browser JS (no build step), Firebase JS SDK compat build 10.14.1 from `https://www.gstatic.com/firebasejs/10.14.1/`, `qrcode-generator@1.4.4` from jsDelivr, Node 22 `node:test`, Playwright (preinstalled), and the Firebase emulator via `firebase-tools` (dev only).

**Spec:** `docs/superpowers/specs/2026-12-18-party-mode-design.md`

## Global Constraints

- Static GitHub Pages site. No server code and no build step. Dev-only `package.json`, with `node_modules/` gitignored.
- Solo mode behaves exactly as it does today. Its smoke test (Task 1) must stay green after every task.
- Clip stages are `[0.5, 1, 2, 4, 8, 16]` seconds, and points are `[100, 80, 60, 40, 20, 10]`.
- Each wrong guess is `-25`, every time, and scores may go below zero.
- Guessing opens the moment a song starts (Start game / Next song), before any clip is played.
- The first correct answer wins. Later guesses for that song are ignored and not penalized.
- Reveal is only available on the last stage (16s) and awards no points.
- The host never plays. Only the host device makes sound.
- Room code: 4 letters from `ABCDEFGHJKLMNPQRSTUVWXYZ` (no I or O). The join URL is `<site>#join=CODE`, and the host resume URL is `<site>#host=CODE`.
- Song count is chosen from 10, 15 or 20.
- Names are trimmed and capped at 20 characters. Guess text is capped at 80. Everything from the database is rendered escaped (`ND.esc`).
- A name can be taken over only while its player is offline. Name matching is case-insensitive and trimmed.
- Any `?v=N` cache-busting number in `index.html` is bumped whenever a script or stylesheet changes.
- Firebase web config goes in `config.js` as `firebase: {...}`. With no config, Party mode shows "Party mode isn't set up yet" and nothing else breaks.

## Review Focus

1. **The host phone sleeps or the host tab reloads mid-song.** It returns to the same song and stage, and guesses that arrived meanwhile are judged in order. Test: Task 6, "host reload resumes and judges queued guesses".
2. **Two players send the right answer within milliseconds.** There is exactly one winner, and the second correct guess is ignored with no penalty. Test: Task 2, `judge: second correct guess after a win is ignored`.
3. **A guess for the previous song lands after Next.** It is ignored with no penalty. Test: Task 2, `judge: guess for another song is ignored`.
4. **Hostile or odd text in a name or guess** (`<img src=x onerror=alert(1)>`, 500 characters, empty). The text is shown escaped on the TV, and the database refuses over-length text. Tests: Task 3, `rules: rejects guess text over 80 chars`, and Task 6, "html in a guess renders as text".
5. **Someone types "chloe " while Chloe is online.** They get "That name's taken", and Chloe keeps her points. Test: Task 2, `resolveClaim: same name differing in case/space while online is taken`.

---

### Task 1: Shared helpers, matching module and solo smoke test

**Files:**
- Create: `match.js`, `package.json`, `.gitignore`, `tests/match.test.mjs`, `tests/e2e/solo.test.mjs`, `tests/e2e/helpers.mjs`
- Modify: `app.js`, `index.html`

**Interfaces:**
- Produces `match.js`, a UMD module: `isMatch(guess: string, title: string): boolean` and `norm(s: string): string`. It sets `window.NDMatch` in the browser and `module.exports` in Node. The code is moved verbatim from `app.js` (`norm`, `loose`, `lev`, `close`, `isMatch`), and `app.js` now uses `NDMatch`.
- Produces `window.ND = { CFG, STAGES, POINTS, MAXS, REDIRECT, esc, store, sleep, shuffle, RECORD, view, copy, isMatch, findClips, pickPlaylist, pasteView, initAudio, playClip, stop, chime, home }`.
- Changed signatures in `app.js`:
  - `playClip(sec: number, delay = 0, url = currentUrl()): Promise<void>`, where `currentUrl()` is solo's current song preview.
  - `findClips(songs: Array<{title,artist}|{raw}>, n: number, onProgress(found:number)): Promise<ItunesTrack[]>`, extracted from `build()`. It keeps the 3.1s spacing and returns full iTunes result objects (`trackId, trackName, artistName, previewUrl, artworkUrl100, trackViewUrl`). `build()` now calls it.
  - `pickPlaylist(next = build)` and `pasteView(next = build)`, where `next(name, songs)` receives the picked songs.
  - Before a Spotify login, `store.set("nd_intent", "party")` is set when Party mode started it. After `finishLogin`, `route()` calls `ND.party.hostSetup()` instead of `pickPlaylist()` when the intent is `"party"`, then clears the intent.
- `helpers.mjs` exports `serve(): Promise<{url, close}>`, a static server on the repo root, and `mockItunes(page, tracks)`, which fulfills JSONP for `itunes.apple.com` (the same approach as before: read the `callback` param and return `cb({results})`). It also exports `silentWav`, a path to a generated 30s WAV used as `previewUrl`.

- [ ] **Step 1: Write the failing tests**

`tests/match.test.mjs` (node:test):
```js
assert.equal(isMatch("mr brightsid", "Mr. Brightside"), true);
assert.equal(isMatch("i cant get no satisfaction", "(I Can't Get No) Satisfaction"), true);
assert.equal(isMatch("hey jude", "Hey Jude - Remastered 2015"), true);
assert.equal(isMatch("baby", "Toxic"), false);
assert.equal(isMatch("", "Toxic"), false);
```
`tests/e2e/solo.test.mjs`: open `#g=<code for 2 mocked tracks>`, click `#start`, guess wrong then right, and assert `.verdict` is `"+80 points"`. Next, give up on song 2 (6 skips) and assert `#count` ends at `80`. Assert no `pageerror`.

- [ ] **Step 2: Run them and see `match.test` fail** (no `match.js`). Run `npm test`. `package.json` has `"test": "node --test tests/"` and devDependencies `firebase-tools`, `firebase@10.14.1` and `@firebase/rules-unit-testing`. Run `npm install` first.
- [ ] **Step 3: Create `match.js`, refactor `app.js` to the signatures above, load `match.js` before `app.js` in `index.html`, and expose `window.ND`**
- [ ] **Step 4: Run `npm test`.** Expected: both pass.
- [ ] **Step 5: Commit** `git commit -m "Extract matching, expose shared helpers, add solo smoke test"`

### Task 2: Referee (pure game rules)

**Files:**
- Create: `referee.js` (UMD: `window.NDReferee` / `module.exports`), `tests/referee.test.mjs`

**Interfaces:**
- Consumes: `isMatch` from `match.js`.
- Produces:
  - `createReferee({ songs: Array<{title:string}>, stages: number[], points: number[], penalty: number, isMatch }) → Referee`
  - `Referee.state → { phase: "lobby"|"playing"|"won"|"revealed"|"podium", song: number, stage: number, winner: {pid, pts}|null }`
  - `start(): void`, which sets `playing`, song 0, stage 0.
  - `skip(): boolean`, which advances the stage and returns false when already on the last stage or not `playing`.
  - `canReveal(): boolean`, true only when `playing` on the last stage.
  - `reveal(): void`
  - `next(): void`, which moves to the next song at stage 0 in `playing`, or to `podium` after the last song.
  - `judge({ key: string, pid: string, text: string, song: number }) → { type: "win", pid, pts } | { type: "wrong", pid, delta: -25 } | { type: "ignored" }`
  - `snapshot(): object` and `static restore(snapshot, opts) → Referee`. The snapshot includes the processed guess keys for the current song.
  - `resolveClaim(players: {[pid]: {name, uid, online}}, uid: string, name: string) → { action: "create"|"reassign"|"taken"|"same", pid?: string }`, where `"same"` means that pid already belongs to this uid.
  - `standings(players) → Array<{ pid, name, score, place }>`, sorted by score descending then `joinedAt` ascending. Tied scores share a place.

- [ ] **Step 1: Write the failing tests** (in `tests/referee.test.mjs`, two songs: `"Toxic"`, `"Hey Jude"`)
```js
test("judge: blind guess before any clip can win 100", () => { r.start(); deepEqual(r.judge(g("k1","p1","toxic",0)), {type:"win",pid:"p1",pts:100}); });
test("judge: wrong guess is -25 every time", ...)              // two wrong guesses → two {type:"wrong",delta:-25}
test("judge: points follow the stage", ...)                    // skip() twice → win pts 60
test("judge: second correct guess after a win is ignored", ...)// p1 wins, p2 correct → {type:"ignored"}
test("judge: wrong guess after a win is ignored", ...)
test("judge: guess for another song is ignored", ...)          // after next(), guess with song:0 → ignored
test("judge: same key twice is ignored", ...)
test("skip: false on last stage; canReveal only there", ...)
test("reveal: no winner, phase revealed; next() after last song → podium", ...)
test("snapshot/restore keeps song, stage and processed keys", ...)
test("resolveClaim: new name → create", ...)
test("resolveClaim: same name differing in case/space while online is taken", () => {
  equal(resolveClaim({p1:{name:"Chloe",uid:"u1",online:true}}, "u2", " chloe ").action, "taken"); });
test("resolveClaim: same name while offline → reassign p1", ...)
test("resolveClaim: own uid → same", ...)
test("standings: ties share a place", ...)                     // scores 100,100,-25 → places 1,1,3
```
- [ ] **Step 2: Run `npm test`.** Expected: the referee tests fail because the module is not found.
- [ ] **Step 3: Implement `referee.js` to the interface above**
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "Party referee: scoring, ties, claims, standings"`

### Task 3: Database rules and relay, tested on the Firebase emulator

**Files:**
- Create: `database.rules.json`, `firebase.json` (database emulator on port 9000, auth on 9099, project `demo-needle-drop`), `relay.js`, `tests/rules.test.mjs`, `tests/relay.test.mjs`
- Modify: `package.json`, adding `"test:fb": "firebase emulators:exec --only database,auth --project demo-needle-drop 'node --test tests/rules.test.mjs tests/relay.test.mjs'"`

**Interfaces:**
- Data shape under `rooms/{CODE}`: `host` (uid), `createdAt`, `songCount`, `state {phase, song, stage, winner?, answer?}`, `players/{pid} {name, uid, score, online, joinedAt}`, `claims/{uid} {name, result?}`, `guesses/{song}/{key} {pid, text, at}` and `feed/{key} {pid, name, text, delta, song}`.
- Rules (`database.rules.json`). Everyone must be signed in to read `rooms/$code`. Write access:
  - `host`: only when creating the room, and only as `auth.uid`.
  - `createdAt`, `songCount`, `state` and `feed`: the host only.
  - `players/$pid`: the host for every field. The player whose `uid == auth.uid` may write only `online` (boolean).
  - `claims/$uid`: that uid may write `name` (a string of 1–20 characters). Only the host writes `result`.
  - `guesses/$song/$key`: a new key only. `pid` must be a player whose `uid == auth.uid`. `text` is a string of 1–80 characters, and `at == now`. It is allowed only when `state.phase == "playing"` and `$song == state.song + ''`.
  - A whole room may be deleted by anyone signed in once `createdAt < now - 86400000`.
- Produces `relay.js`, exposed as `window.NDRelay.createRelay(config)`. It uses the global `firebase` compat API. When `config.emulator` is set (`{db:"http://127.0.0.1:9000", auth:"http://127.0.0.1:9099"}`), it connects to the emulator.
  - `ready(): Promise<uid>`
  - Host side:
    - `createRoom(code, songCount): Promise<void>`, which rejects with `"exists"` if the room exists.
    - `cleanupOldRooms(): Promise<void>`
    - `setState(code, state)`
    - `setScore(code, pid, score)`
    - `addPlayer(code, pid, {name, uid})`, which sets score 0 and `joinedAt` to the server time.
    - `setPlayerUid(code, pid, uid)`
    - `answerClaim(code, uid, result: pid|"taken")`
    - `pushFeed(code, item)`
    - `onClaims(code, cb(uid, {name})) → off`
    - `onGuesses(code, song, cb(key, guess)) → off`, ordered by `at`.
  - Shared:
    - `onState(code, cb) → off`
    - `onPlayers(code, cb(players)) → off`
    - `onFeed(code, cb(key, item)) → off`
  - Player side:
    - `claim(code, name): Promise<pid|"taken">`, which writes the claim and waits up to 10s for a result.
    - `setOnline(code, pid)`, which also sets `onDisconnect` to false.
    - `guess(code, song, pid, text)`

- [ ] **Step 1: Write the failing rules tests** (`@firebase/rules-unit-testing`, using the authed contexts `host` and `p1`):
  - `rules: host creates room; second create fails`
  - `rules: player cannot write state, score or feed`
  - `rules: player can set own online, not another's`
  - `rules: guess allowed only while playing and for current song`
  - `rules: rejects guess text over 80 chars`
  - `rules: rejects guess with someone else's pid`
  - `rules: claim name over 20 chars rejected; player cannot write claim result`
  - `rules: room older than a day can be deleted, a new one cannot`
- [ ] **Step 2: Write the failing relay test.** `relay: claim → host answers → guess reaches host in order` uses two relay instances (the host and a player) in Node, with `globalThis.firebase` from `firebase/compat/app`, `firebase/compat/auth` and `firebase/compat/database`.
- [ ] **Step 3: Run `npm run test:fb`.** Expected: failures (no rules or relay yet).
- [ ] **Step 4: Write `database.rules.json` and `relay.js` to the interfaces above**
- [ ] **Step 5: Run `npm run test:fb`.** Expected: all pass.
- [ ] **Step 6: Commit** `git commit -m "Firebase rules and relay with emulator tests"`

### Task 4: Host screens

**Files:**
- Create: `party-host.js`, `party.css`
- Modify: `app.js` (home gets a **Party mode** button and a **Join a party** 4-letter code box; `route()` handles `#host=CODE` and `#join=CODE`), `index.html` (load `party.css`, `referee.js`, `relay.js`, `party-host.js` and `party-player.js`; Firebase and QR scripts are injected lazily on first party use), `config.js` (`firebase: null`)

**Interfaces:**
- Consumes `ND.*` (Task 1), `createReferee`, `resolveClaim` and `standings` (Task 2), and `createRelay` (Task 3).
- Produces `ND.party.hostSetup()` (the entry from the home button and after the Spotify return) and `ND.party.hostResume(code)`.
- Saves host data to localStorage `nd_party_host_<CODE>` as `{ songs: ItunesTrack[], ref: Referee.snapshot() }` after every referee change.

Screen flow (see the spec for copy and sketches):
1. **Setup:** song source (`pickPlaylist(next)` or `pasteView(next)`), then pick the song count (buttons 10 / 15 / 20).
2. Generate the code and call `createRoom` (retry with a new code on `"exists"`), then `cleanupOldRooms()`, and set the hash to `#host=CODE`.
3. **Lobby:** a big code and QR (`qrcode(0,"M")` for `<site>#join=CODE`), the players joining (newest animates in), clip loading progress from `findClips(songs, count, …)`, and a **Tap to start** button that calls `initAudio()` and requests a wake lock. **Start game** is enabled once there is at least one player and loading is done.
4. **Round (TV):** the code and QR stay in the corner, with "Song n / N", the timeline, and the record. The record and **Play** call `playClip(STAGES[stage], 0, song.previewUrl)`. **Skip +Xs** calls `ref.skip()` and `setState`. **Reveal** appears only when `canReveal()`. There is a live wrong-guess feed (last 5, "Sam guessed *Baby* ✕ −25") and a scoreboard row.
5. **Claims:** for each claim, apply `resolveClaim`, then `addPlayer` / `setPlayerUid` / `answerClaim`.
6. **Guesses:** for each guess, `ref.judge(...)`. On `wrong`: `setScore(score−25)` and `pushFeed`. On `win`: `setScore`, then `setState({phase:"won", winner, answer:{title, artist, art}})`. The TV shows "**Name** got it! +pts" with the existing ring and spark burst, `chime()`, and the song from `playClip(Infinity, 0.5, url)`. The song cannot start from a tap here, so if it doesn't start, show a **Play song** button.
7. **Revealed:** "Nobody got it" with the shake animation, the answer, and the song playing. **Next song** calls `ref.next()` and `setState`.
8. **Podium:** reveal 3rd, then 2nd, then 1st (800ms apart, with confetti), then the full standings from `standings()`.
9. **Resume:** `#host=CODE` with saved data restores the referee, re-subscribes, and judges any unprocessed guesses for the current song in `at` order. If there is no saved data: "This party can't be resumed on this device."
10. With no `CFG.firebase`, Party mode shows "Party mode isn't set up yet."

- [ ] **Step 1: Write the failing e2e test** `tests/e2e/party-host.test.mjs` (emulator; `www.gstatic.com/firebasejs/10.14.1/*-compat.js` is routed to the matching files in `node_modules/firebase/`, `config.js` is routed to a version with emulator config, and iTunes is mocked). Paste 3 songs, pick 10 (expect 3 found), and assert that the lobby shows a 4-letter code matching `/^[A-HJ-NP-Z]{4}$/` and that the QR `<svg>` or `<img>` exists.
- [ ] **Step 2: Run** `npm run test:fb -- tests/e2e/party-host.test.mjs` (or extend the `test:fb` script to include `tests/e2e/party-*.test.mjs`). Expected: FAIL.
- [ ] **Step 3: Implement steps 1–10 above in `party-host.js`, with the styles in `party.css`.** The TV layout is two columns at ≥900px wide (stage on the left; code/QR, feed and scoreboard on the right) and stacks on phones. Reuse the existing motion classes (`enter`, `pop`, `ring`, `spark`, `shake`).
- [ ] **Step 4: Run the test.** Expected: PASS. Also run `npm test`: the solo smoke test still passes.
- [ ] **Step 5: Commit** `git commit -m "Party mode host screens"`

### Task 5: Player screens

**Files:**
- Create: `party-player.js`
- Modify: `party.css`

**Interfaces:**
- Consumes `createRelay` and `ND.esc`/`view`/`store`.
- Produces `ND.party.join(code)`.
- Saves player data to localStorage `nd_party_player_<CODE>` as `{ pid, name }`.

Behavior:
- **Join:** a name box (maxlength 20) calls `claim`. On `"taken"`, show "That name's taken. Pick another." On success, save the player data and call `setOnline`. If saved player data exists and its pid's `uid` matches, skip the claim.
- **Pad** (lobby or playing): the code, name, score and rank from `onPlayers` with `standings`, a guess box (`maxlength 80`, cleared after each send), and own wrong guesses for the current song from `onFeed` filtered by pid and song (with the shake animation and "−25"). In the lobby the box is disabled and says "Waiting for the host to start."
- **Won:** the winner's phone shows "You got it! +pts" with the burst. Others see "**Name** got it" plus the title and artist. The box is disabled.
- **Revealed:** "Nobody got it" plus the answer.
- **Podium:** your place and final score (for example "2nd · 140 pts").
- When the page becomes visible again, call `setOnline` again.

- [ ] **Step 1: Extend the e2e test.** `tests/e2e/party-flow.test.mjs` uses a host page and two player pages, each in its own browser context, so each gets its own anonymous sign-in:
  - Players "Chloe" and "Sam" join and appear on the TV.
  - The host starts. Sam guesses "Baby", and the TV feed shows `Sam guessed` and `−25`, and Sam's score reads `-25`.
  - Chloe guesses the right title. The TV shows `Chloe got it! +100`, Chloe's phone shows `You got it`, and Sam's phone shows `Chloe got it` plus the title.
  - A third context joins as " chloe " while Chloe is online and sees `That name's taken`.
  - Sam guesses `<img src=x onerror=alert(1)>`. The TV shows the literal text, and no `img` appears in the feed (the case "html in a guess renders as text").
  - Next, then 5 skips, then Reveal. Every screen shows `Nobody got it`.
  - Next, then the last song is won, and the podium shows Chloe 1st. Chloe's phone shows `1st`.
- [ ] **Step 2: Run it.** Expected: FAIL (the player screens don't exist).
- [ ] **Step 3: Implement `party-player.js` and the phone styles**
- [ ] **Step 4: Run `npm run test:fb` and `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "Party mode player screens"`

### Task 6: Resilience, then ship

**Files:**
- Modify: `tests/e2e/party-flow.test.mjs`, `README.md`, `index.html` (bump `?v=`), `config.js` (owner's Firebase config, when provided)

- [ ] **Step 1: Add the failing tests**
  - "host reload resumes and judges queued guesses": mid-song, close the host page, then Sam guesses wrong and Chloe guesses right. Reopen `#host=CODE`, and assert the TV shows `Chloe got it!` and that Sam's score dropped 25.
  - "player rejoin keeps points": close Chloe's context, open a new one, join as "Chloe", and assert the score is unchanged.
  - "late joiner can play": "Kev" joins mid-game, appears with 0, and can guess.
- [ ] **Step 2: Run them.** Fix whatever fails in `party-host.js` and `party-player.js`. Then all of `npm test` and `npm run test:fb` should pass.
- [ ] **Step 3: Document the owner setup in `README.md`.** The steps: create a Firebase project, add a Web app, create a Realtime Database (US), enable Anonymous sign-in, paste the web config into `config.js` as `firebase`, and paste `database.rules.json` into Database, then Rules.
- [ ] **Step 4: Commit and push** `git commit -m "Party mode: resilience tests, setup docs" && git -c push.negotiate=true push`
- [ ] **Step 5: Once the owner sends the Firebase config,** put it in `config.js`, bump `?v=`, push, and hand over the live checklist: a host on a computer cast to the TV plus two phones (one on Wi-Fi, one on cell data).
