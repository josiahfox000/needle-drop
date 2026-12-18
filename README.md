# Needle Drop

A guess-the-song game for friends. Pick a playlist, get a link, and everyone guesses the same songs from clips that grow from 0.5s to 16s.

- Song lists come from your Spotify playlists (login with PKCE, no secret) or from songs you paste in.
- Audio is 30-second previews from Apple's iTunes Search API.
- Plain HTML/CSS/JS with no build step, hosted on GitHub Pages.

## Setup
1. Create a Spotify developer app and add this site's address (e.g. `https://USERNAME.github.io/needle-drop/`) as a Redirect URI.
2. Paste the app's Client ID into `config.js`.
