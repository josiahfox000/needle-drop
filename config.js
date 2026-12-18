// Settings for Needle Drop.
// spotifyClientId: paste the Client ID from your Spotify developer app here.
// Leave it empty and the game still works with "Paste songs instead".
window.NEEDLE_CONFIG = {
  spotifyClientId: "706b1e25dc7a4ad094222ee6b1b5cde4",
  songsPerGame: 10,
  country: "US",
  // Firebase (Party Mode's live connection). These are public web settings, not passwords.
  firebase: {
    apiKey: "AIzaSyDCgZ5ojd5DtafJW8nI1a68YQQMOkbmNE0",
    authDomain: "needle-drop-f1aa1.firebaseapp.com",
    databaseURL: "https://needle-drop-f1aa1-default-rtdb.firebaseio.com",
    projectId: "needle-drop-f1aa1",
    storageBucket: "needle-drop-f1aa1.firebasestorage.app",
    messagingSenderId: "304234539040",
    appId: "1:304234539040:web:9e32ebb6b5e9893caff445"
  }
};
