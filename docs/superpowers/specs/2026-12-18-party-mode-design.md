# Needle Drop: Party Mode design

Date: 2026-12-18 · Status: draft for approval

## Intent

Needle Drop is a guess-the-song game (static site on GitHub Pages: `index.html`, `app.js`, `style.css`, `config.js`). Today each person plays solo on their own phone and they compare scores afterward.

Party Mode is a live version for a room of friends. One person hosts from a phone or computer that is cast to the TV. The TV is the only thing that plays sound and the shared screen. Everyone else joins on their own phone, which is only an answer pad. The host controls the music. Players race to type the song title, and the first right answer wins the points.

The why: game nights with friends in the same room, with the TV as the centerpiece and lots of reaction and trash talk.

## Goals

- A friend can join in seconds by scanning a QR code (or typing a 4-letter room code) and entering a name, at any time, even mid-game.
- The host runs the pace by hand: play or replay the clip, skip to the longer clip, reveal, next song.
- Answers land instantly. The first right answer wins. Wrong guesses cost points and are shown on the TV for laughs.
- Big, fun moments: "Chloe got it! +80" with an animation, and a podium at the end.
- It works on home Wi-Fi and on cell data, and it's free.

## Non-goals

- Phones playing audio (only the host device plays sound).
- The host playing as a contestant (the host is strictly the DJ).
- Accounts, saved game history, chat, teams.
- Remote play over a video call (it might technically work, but it's not designed for).

## Anti-goals (failure even if it "works")

- A connection that drops or lags at a party: reliability beats features.
- Any way for players to see the answer before it's revealed.
- Anything that costs money.
- Breaking or changing solo mode.

## Constraints

- Static hosting on GitHub Pages: no server of our own. Plain HTML/CSS/JS with no build step, matching the existing code style.
- Host audio reuses the existing playback engine in `app.js` (`playClip`, `stop`, `chime`, the Web Audio path with the `<audio>` fallback, the iPhone unlock on a "Tap to start" tap). iPhone rules apply: sound must start from a tap.
- The song source is the same as solo: the host's Spotify playlist (PKCE login, host only) or pasted songs. Previews come from the iTunes Search API via JSONP, which allows about 20 lookups a minute.
- The live relay is Firebase Realtime Database on the free Spark plan (100 simultaneous connections, plenty for a party), plus Firebase Anonymous Auth. The owner sets up the Firebase project and pastes the web config; it goes in `config.js`.

## Approaches considered

1. **Firebase Realtime Database (chosen).** Hosted live sync with a free tier that doesn't sleep, and it works over Wi-Fi and cell data. Cost: a one-time ~5 minute Firebase project setup by the owner.
2. **PeerJS (direct phone-to-phone WebRTC).** Zero setup, but phones on cell data behind carrier NAT often can't reach the host without a paid relay (TURN). Rejected on reliability.
3. **Supabase Realtime.** Similar to Firebase, but free projects pause after a week of inactivity, which is bad for a game played now and then. Rejected.

## How it works (decided with the owner)

### Starting a party (host)
- The home screen gets a **Party mode** button next to the solo options.
- The host picks a Spotify playlist or pastes songs (same flow as solo), then picks **10, 15 or 20 songs**.
- The room is created immediately and the lobby shows while song clips load in the background, with progress shown. *(Builder's call, decided here: create the room first so friends can join during the ~1 minute load.)*
- The host taps **Tap to start** (this also unlocks audio), then **Start game** once ready. Start is allowed once at least one player has joined and the songs are loaded.

### Joining (players)
- The host screen always shows a big **QR code** and the **4-letter room code** (letters only, avoiding look-alikes). They stay on screen the whole game, because late joiners are welcome.
- The QR opens `…/needle-drop/#join=CODE`. Typing the code on the home screen does the same.
- The player enters a name and appears on the TV. Late joiners start at 0.
- **Rejoining:** if a phone locks or the page closes, rejoining with the same name (case-insensitive) in the same room takes over that player and keeps their points. The phone also remembers its player in localStorage for a seamless reload. *(Proposed by Claude, accepted.)*
- **No name stealing:** a new phone can take over a name only while that player is offline. The new phone sends a claim request, and the host (the referee) moves the player to the new sign-in. If the name's owner is still online, the joiner is asked to pick another name. *(Claude's call, from the builder check.)*

### A round
- Each song starts at the 0.5s clip. Clip stages are the same as solo: 0.5, 1, 2, 4, 8, 16 seconds.
- **The host plays and replays** the current clip as often as they like. Only the host skips: they check with the room out loud, then tap **Skip** to move to the next longer clip.
- **Guessing opens the moment a song starts** (when the host taps Start game or Next song), even before the first clip is played. Blind guesses are allowed on purpose: a lucky one wins 100 points, and wrong ones still cost 25. *(Owner's call.)* Players type title guesses on their phones at any time while the song is live. Matching is the same forgiving title-only matching as solo (`isMatch`).
- **First right answer wins** the song. Points are the same as solo for the clip stage at that moment: 100, 80, 60, 40, 20, 10.
- **Each wrong guess costs 25 points**, every time, and scores can go below zero.
- **Wrong guesses show on the TV** as a live feed, like "Sam guessed *Baby* ✕ −25". The guesser's phone also lists their own wrong guesses.
- **Ties:** whichever right answer reaches the game first wins (judged in arrival order, below).
- **Nobody gets it:** once on the 16s clip, the host gets a **Reveal** button. The TV shows the answer with a "Nobody got it" animation, and no points are given.

### The win moment
- **TV:** a big "Chloe got it! +80" with the confetti/ring burst, the album art bobbing, and the song playing in full on repeat (same as the solo reveal). The scoreboard ticks up.
- **Winner's phone:** "You got it! +80" celebration.
- **Other phones:** "Chloe got it" plus the song title and artist.
- The host taps **Next song** when the room is ready.

### The end
- After the last song, the TV does a **podium** reveal: 3rd, then 2nd, then the winner, with confetti, then the full standings.
- Each phone shows that player's place and final score.

### Screen sketches

TV (host):
```
 NEEDLE DROP · PARTY        join: JAZZ  [QR]
 ─────────────────────────────────────────
 Song 3 / 10        [■□□□□□] 0.5s
             ( spinning record )
        [ Play ]          [ Skip +0.5s ]
   Sam guessed "Baby" ✕ −25
 ─────────────────────────────────────────
 Chloe 180 · Josiah 100 · Sam −25 · Kev 0
```

Phone (player):
```
  Needle Drop · JAZZ
  Josiah · 140 pts · 2nd
  ┌─────────────────────┐
  │ Name that song    → │
  └─────────────────────┘
  ✕ Baby  (−25)
```

The look follows the current dark, glowing record style, laid out for a TV (16:9, big type) on the host and for a phone on players. The host screen must also work on a phone that's being cast.

## The host is the referee (key design rule)

The answers never go into the database before they're revealed, so players can't peek. The host device keeps the song list and titles in memory and judges every guess:

- Players only **append guesses** (`{player, text, serverTime}`) and their own name.
- The host listens for guesses in arrival order (server timestamp, then push key), checks each with `isMatch`, and writes the outcome: score changes, the wrong-guess feed, the winner. Once a song has a winner, later guesses for that song are ignored and not penalized.
- The song title and artist are written to the shared state only at the win or reveal moment.

Proposed data shape (the builder may refine it):
```
rooms/{CODE}/
  host: uid
  createdAt, songCount
  state: { phase: lobby|loading|playing|won|revealed|podium|ended,
           song: n, stage: k, winner: {pid,name,pts}?, answer: {title,artist,art}? }
  players/{pid}: { name, score, online, joinedAt }
  guesses/{song}/{pushId}: { pid, text, at: serverTimestamp }
  feed/{pushId}: { name, text, delta }        // wrong-guess feed for the TV
```

Security rules (owner pastes them into the Firebase console): everyone is signed in anonymously. Only the host's uid may write `state`, scores and `feed`. A player may write only their own player name/online flag and append guesses for the current song. Rooms are readable only by signed-in users who know the code.

## Host reliability *(Claude's call, from the builder check)*
- The game survives the host page reloading or crashing. The host saves the song list, the current song and clip stage, the scores it has judged, and the last guess it processed to localStorage. On reload it reopens the same room (Firebase keeps the same anonymous sign-in in the same browser) and judges any guesses that came in while it was away, in order.
- The host screen asks the device to stay awake (Screen Wake Lock) while a party is running.

## Owner setup (one time, ~5 minutes)
1. Create a free Firebase project and add a Web app.
2. Create a Realtime Database and turn on Anonymous sign-in.
3. Paste the web config to Claude (it goes in `config.js`; Firebase web config is not secret) and paste the provided security rules into the console.

## Left to the builder
- Exact data shape, the presence/online mechanism (Firebase `onDisconnect`), and cleanup of old rooms (for example, the host deletes rooms older than a day when it creates one).
- The QR library (a pinned CDN build) and the Firebase SDK version (pinned, loaded from Google's CDN).
- How to structure the code (for example, splitting party code into `party.js`) while keeping solo mode unchanged.
- Testing: Firebase can't be reached from the build environment, so test the referee logic (ordering, ties, scoring, rejoin) against an in-memory fake relay, and leave the live check to the owner.
- Exact animations, as long as they match the existing motion style and respect reduced motion.
