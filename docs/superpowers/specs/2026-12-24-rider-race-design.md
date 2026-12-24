# Needle Drop: Rider Race (party juice) — design

## Why
Party nights should feel like a game, not a quiz. A right answer should feel like grabbing a star:
big, loud, satisfying. Josiah wants everyone to have their own little character, riding a flying
instrument, racing across the TV toward a finish line.

## What Josiah decided
- Party Mode: when you join, you make a pixel-art character (customizable) and pick a flying instrument to ride.
- Characters are sprites: cozy 16-bit RPG style (inspo: chunky top-down village sprites), but cooler and music themed. Original art only.
- The TV shows a race. More points = further along. Finish line sits at the end of the playlist: whoever is furthest after the last song wins (= highest score, same as today).
- Getting it right must be more fun and satisfying.
- Built with 5 parallel agents.

## Approaches (considered)
1. **Sprites drawn in code** (pixel grids in JS, rendered crisp to canvas, layered parts with palette swaps). No art files, every combo works, tiny. **Picked**: fits the no-build static site and makes customization free.
2. Hand-drawn PNG sprite sheets: prettier per piece, but every hair x outfit x instrument combo needs art; can't be generated here reliably.
3. Emoji/CSS characters: fastest, but not sprites, not what he asked for.

## Design (my calls marked *)
**Phone, joining:** name → character screen → instrument screen → Join.
- Character parts: skin tone (6), hair style (6, e.g. spiky, afro puff, buns, long, mohawk, beanie) and hair color (8), outfit style (4: hoodie, band tee, leather jacket, robe/cape) and outfit color (8), accessory (6: none, headphones, shades, crown, mic headset, star earrings)*. Big live preview, ‹ › arrows per part, a "Shuffle" button. Starts randomized*.
- Instruments (10)*: electric guitar, keytar, trumpet, saxophone, drum kit, violin, grand piano, harp, tuba, turntable. Each rider sits on/straddles it; it has a little trail (notes/sparkles) while flying.
- One rider per instrument: taken ones show greyed with the owner's name*. If two people grab the same one at the same instant, the host gives the second one the next free instrument*. With more than 10 players, duplicates are allowed*.
- Look saved on the phone and reused next party*. Rejoining keeps your look.

**TV, the race (replaces the score strip in rounds; lobby shows riders hovering at the start):**
- Pixel sky lane per player, start on the left, checkered finish flag on the right, name + score tag by each rider. Riders bob idly.
- Position = score / track length, track length = max(60 × songs, leader score × 1.1)*. Negative scores sit at the start, sputtering*.
- Right answer: that rider rockets forward with a speed trail and a burst of music notes, TV shake, "+80" pops over them, a happy jingle (pitched higher the faster you got it)*. Ranks re-sort with a slide.
- Wrong guess: the rider wobbles, a puff of smoke, slides back a bit; a low "bonk" sound*.
- Last song done → podium: riders fly across the finish, top 3 land on the podium on their instruments, confetti.

**Phone, during play:** your rider shown small next to your score*. On your win: full-screen color flash, your rider doing a loop, burst of notes, jingle (phones stay silent for clips; the win jingle is short and only on your own win)*.

**Solo mode:** same juice on a right answer: note burst, jingle, streak counter for back-to-back right answers*.

## Non-goals
No accounts, no unlockables, no sound on phones except your own win jingle, no change to scoring rules.

## Anti-goals
- Must not copy any existing game's characters/art.
- Must not slow the game: no big downloads; the race must stay smooth on a laptop casting to a TV.
- Must not break current party flow, rejoin, or solo mode.

## Left to the builder
Exact pixel art, palettes, animation timings, sound synthesis (Web Audio, no files), lane layout for 1–12 players.
