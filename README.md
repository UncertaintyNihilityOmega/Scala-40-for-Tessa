# Board Games with Tessa

**Play it here: https://uncertaintynihilityomega.github.io/Board-Games-with-Tessa/**

Italian card games in the browser:

- **Scala 40**: the Italian rummy with jokers. Open with 40 points, then race to discard your last card.
- **Machiavelli**: the rummy where the whole table belongs to everyone. On your turn you can split runs, borrow cards from sets and rearrange everything on the table to fit your cards in.

Both games can be played against the computer (three levels), as pass-and-play on one device, or **online with friends by sending them a link**. Scala 40 also has a daily challenge.

It is a plain static website (HTML, CSS, JavaScript), so GitHub Pages can host it for free.

## Machiavelli rules and variants

Two 52-card packs. On your turn you either **play** cards from your hand onto the table, rearranging any groups already there, or you **draw** one card. When you finish, every group on the table must be a valid set (3–4 of a rank, different suits) or run (3+ in a row in one suit, ace low or high). The first player to empty their hand wins the hand.

Sources disagree on the details, so every variant can be chosen before a game (four ready-made rule sets, or mix your own):

| Option | Choices | Where it comes from |
| --- | --- | --- |
| Cards each | 12 · **13** · 15 | 13 Pagat; 15 Board Game Arena; 12 Wikipedia |
| Jokers | **none** · 2 · 4 (max one per group) | Classic has none; the “matti” variant uses 2 |
| First play | **anything** · own melds only · own melds worth 36+ | “Thirty-Six” variant (Wikipedia) |
| Each turn | **play or draw** · draw, then play | Classic / the compulsory-draw variation |
| Scoring | one hand · **1 point per card left** · card values (joker 25, faces 10, ace 1) | BGA / Pagat / Scarne |
| Deck runs out | **keep playing** (pass if you can’t play) · hand ends | Board Game Arena: fewest cards wins |

Ready-made sets: **Classic** (Pagat), **One hand** (Board Game Arena), **Jokers**, **Thirty-Six**.

The computer players use a table solver that finds the rearrangement of the whole table that plays the most cards. *Easy* only lays its own melds and adds cards to the ends of groups, *Normal* rearranges the groups near its cards, and *Hard* searches the whole table. The **Hint** button uses the same solver.

## Playing online with friends

1. Open a game, tap **Online with friends**, type your name and tap **Create a game**.
2. Tap **Copy invite link** (or **Share…** on a phone) and send the link to your friends.
3. They open the link, type their name and tap **Join**. You'll see them appear in the list.
4. Optionally add computer players (and, in Machiavelli, pick the rules), then tap **Start**.

Up to 4 players at a Scala 40 table and 5 at a Machiavelli table (people + computer players).

### How it works without a server

There is no game server to pay for or run. Online play uses **WebRTC** (the browser technology video calls use) through the [PeerJS](https://peerjs.com) library:

- **The host's browser is the game server.** It deals the cards, checks every move and runs the computer players.
- **The free PeerJS broker only makes introductions.** When you create a game, your browser registers a name made from the game code (each game has its own names, so codes never clash). When a friend opens the link, their browser asks the broker where that game is, and the two browsers then connect directly.
- **Cards travel directly between the players' browsers**, not through GitHub or PeerJS. Each guest only receives their own cards; the others' hands arrive as card counts.
- On networks that block direct connections (some office, school or mobile networks), PeerJS's free relay server passes the (encrypted) traffic along instead.

Things to know:

- **The host must keep the game open** until the game ends. If the host closes the tab, the game pauses; if they reopen the game and tap **Continue saved game**, everyone reconnects automatically.
- If a guest reloads or loses signal, they reconnect on their own. If they open the link in a new tab, they get their seat back by joining with the same name. The host can also tap **Let the computer play** for someone who has dropped out.
- The free PeerJS broker has no uptime guarantee. If it's ever down, online play won't connect (the other modes keep working).
- Stats and saved games are stored in each browser (localStorage).

## Put it online with GitHub Pages

1. On GitHub, open the repository → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, pick the **main** branch and the **/ (root)** folder, then **Save**.
3. Wait a minute. The site is at https://uncertaintynihilityomega.github.io/Board-Games-with-Tessa/

Old Scala 40 invite links (`…/#join=code`) still work: the main menu forwards them to Scala 40.

## Running it on your computer

Any static file server works, for example:

```
npx http-server -p 8040
```

then open http://localhost:8040. Online play works locally too (open the invite link in a second tab).

## Files

| File | What's in it |
| --- | --- |
| `index.html` | Main menu: Board Games with Tessa, pick a game |
| `scala40.html` | Scala 40 page |
| `machiavelli.html` | Machiavelli page |
| `js/logic.js` | Cards, meld checking, and the Scala 40 rules, scoring and computer players |
| `js/app.js` | Scala 40 screens, input and game flow |
| `js/mach-logic.js` | Machiavelli rules and variants, the table solver and computer players |
| `js/mach-app.js` | Machiavelli screens, input and game flow |
| `js/mach-i18n.js` | Machiavelli English and Italian text |
| `js/i18n.js` | Shared English and Italian text (and Scala 40's) |
| `js/net.js` | Online play (PeerJS connections) |
| `js/store.js` | Saving stats and games in the browser |
| `js/sound.js` | Sound effects (generated, no audio files) |
| `css/style.css` | Styles |
