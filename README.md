# Needle Drop

A guess-the-song game for friends. Pick a playlist, get a link, and everyone guesses the same songs from clips that grow from 0.5s to 16s.

- **Solo:** share a link; everyone plays the same songs on their own phone and compares scores.
- **Party mode:** one screen on the TV hosts and plays the music; friends join on their phones with a QR code or 4-letter room code and race to type the title. First right answer wins the points; wrong guesses cost 25.
- Song lists come from your Spotify playlists (login with PKCE, no secret) or from songs you paste in. Audio is 30-second previews from Apple's iTunes Search API.
- Plain HTML/CSS/JS with no build step, hosted on GitHub Pages.

## Setup

### Spotify (optional)
1. Create a Spotify developer app and add this site's address (e.g. `https://USERNAME.github.io/needle-drop/`) as a Redirect URI.
2. Paste the app's Client ID into `config.js` as `spotifyClientId`.

### Firebase (needed for Party mode)
1. Go to console.firebase.google.com and create a project (Analytics not needed).
2. Add a **Web app** and copy its config object.
3. **Build → Realtime Database → Create database** (United States). Start in locked mode.
4. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
5. In **Realtime Database → Rules**, replace everything with the contents of `database.rules.json` and click **Publish**.
6. Paste the config into `config.js` as `firebase: { apiKey, authDomain, databaseURL, projectId, ... }`. The web config is not a secret; the rules are what protect the data.

## Development
- `npm install`, then `npm test` (matching, referee, solo smoke test).
- `npm run test:fb` runs the database rules, relay and full party tests against the Firebase emulator (needs Java).
