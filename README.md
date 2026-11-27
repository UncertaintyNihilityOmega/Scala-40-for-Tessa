# Scala 40 for Tessa

Scala 40, the Italian rummy, in the browser. Play against the computer, pass-and-play on one device, the daily challenge, or **online with friends by sending them a link**.

It is a plain static website (HTML, CSS, JavaScript), so GitHub Pages can host it for free.

## Put it online with GitHub Pages

1. On GitHub, open the repository → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick the **main** branch and the **/ (root)** folder, then **Save**.
3. Wait a minute. The game is now at
   `https://<your-github-username>.github.io/Scala-40-for-Tessa/`

## Playing online with friends

1. Open the game, tap **Online with friends**, type your name and tap **Create a game**.
2. Tap **Copy invite link** (or **Share…** on a phone) and send the link to your friends.
3. They open the link, type their name and tap **Join**. You'll see them appear in the list.
4. Optionally add computer players, then tap **Start**.

Up to 4 players per table (people + computer players).

### How it works without a server

There is no game server to pay for or run. Online play uses **WebRTC** — the same browser technology video calls use — through the [PeerJS](https://peerjs.com) library:

- **The host's browser is the game server.** It deals the cards, checks every move and runs the computer players.
- **The free PeerJS broker only makes introductions.** When you create a game, your browser registers a name made from the game code. When a friend opens the link, their browser asks the broker "where is that game?" and the two browsers then connect directly to each other.
- **Cards travel directly between the players' browsers**, not through GitHub or PeerJS. Each guest only receives their own cards; the others' hands arrive as card counts.
- On networks that block direct connections (some office, school or mobile networks), PeerJS's free relay server passes the (encrypted) traffic along instead.

Things to know:

- **The host must keep the game open** until the game ends. If the host closes the tab, the game pauses; if they reopen the site and tap **Continue saved game**, everyone reconnects automatically.
- If a guest reloads or loses signal, they reconnect on their own. If they open the link in a new tab, they get their seat back by joining with the same name. The host can also tap **Let the computer play** for someone who has dropped out.
- The free PeerJS broker has no uptime guarantee. If it's ever down, online play won't connect (the other modes keep working).
- Stats and saved games are stored in each browser (localStorage). The shared daily leaderboard from the original version needs a database and is turned off here.

## Running it on your computer

Any static file server works, for example:

```
npx http-server -p 8040
```

then open http://localhost:8040. Online play works locally too (open the invite link in a second tab).

## Files

| File | What's in it |
| --- | --- |
| `index.html` | Page layout; loads PeerJS and the scripts below |
| `js/logic.js` | Rules, scoring and the computer players |
| `js/app.js` | Screens, input and game flow |
| `js/net.js` | Online play (PeerJS connections, table state on the wire) |
| `js/store.js` | Saving stats and games in the browser |
| `js/i18n.js` | English and Italian text |
| `js/sound.js` | Sound effects (generated, no audio files) |
| `css/style.css` | Styles |
