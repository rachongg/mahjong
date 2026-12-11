# Meowjong

A cozy four-player Hong Kong–style mahjong game in the browser. Play against three cat bots (Mochi, Tofu and Biscuit), or with friends online: each person joins a room from their own device, and cats fill any empty seats.

## Getting started

Requires Node 20+.

```sh
npm install
npm run dev       # start the dev server with hot reload
```

| Command           | What it does                                           |
| ----------------- | ------------------------------------------------------ |
| `npm run dev`     | Dev server at http://localhost:5173, with online rooms |
| `npm run dev:lan` | The same, reachable from other devices on your network |
| `npm run play`    | Build, then run the game server (see below)            |
| `npm start`       | Run the game server on an existing build               |
| `npm test`        | Run the unit tests once (`test:watch` to watch)        |
| `npm run lint`    | ESLint                                                 |
| `npm run format`  | Prettier, writes changes                               |
| `npm run build`   | Production build into `dist/`                          |
| `npm run preview` | Serve the production build                             |
| `npm run check`   | Lint + test + build, what CI runs                      |

## Playing with friends

Online play needs the game server running (`server/`), because the server holds the real game: each player is sent only their own hand, so nobody can peek by inspecting their browser.

**At home, on the same Wi-Fi:**

```sh
npm run play
```

It prints an address like `http://192.168.1.20:8787`. Everyone opens it on their phone or laptop. One person taps the people icon, picks **Create a room**, and shares the four-letter code (or the invite link). Friends join with the code, the host presses **Start game**, and cats take any empty seats. Set `PORT` to use a different port.

**Over the internet:** host the server somewhere that runs Node and allows WebSockets. For example, a free [Render](https://render.com) web service:

- Build command: `npm ci && npm run build`
- Start command: `npm start`

Render sets `PORT` itself. Fly.io, Railway and any VPS work the same way: build, then `npm start`.

To keep the page on a static host (like GitHub Pages) and only run the server elsewhere, build with `VITE_SERVER_URL=wss://your-server.example/ws npm run build`. Without a server, single-player still works and the online card says it can't connect.

How online play behaves:

- If someone's connection drops (or they reload), a cat plays their seat until they're back; they get their seat and hand back automatically. Their name shows _away_ meanwhile.
- If the host drops, the next person becomes host. **Leave room** hands your seat to a cat for good.
- Each hand starts when everyone at the table has pressed **Next hand**.
- A room closes two minutes after the last person leaves.
- Rooms live in the server's memory, so restarting the server ends them.

## Project layout

```
index.html            page markup (header, table, overlays)
public/cat.png        avatar, copied as-is into the build
server/               Node game server for online play
  index.js            serves dist/ and hosts rooms (npm start)
  attach.js           WebSocket endpoint /ws on any HTTP server (also used by Vite in dev)
  rooms.js            rooms, seats, reconnecting; runs one Game per room
src/
  main.js             entry point: wires the app to the UI and starts a local game
  client/             what the UI plays on
    app.js            the current table (local or online), its state and actions
    tables.js         local table (Game in the browser) and online table (server)
  net/connection.js   WebSocket to the server
  core/               pure rules, no state, no DOM
    tiles.js          tile ids 0–33, names, helpers
    shanten.js        tiles-from-ready and hand decompositions
    wall.js           shuffled wall (injectable RNG)
  game/               state and turn flow, no DOM
    Game.js           the engine: deal, draw, discard, claims, win; emits events
    actions.js        player moves as data, shared by the browser and the server
    bot.js            bot discard and claim decisions
    config.js         players, timings, phases
  ui/                 everything that touches the DOM
    render.js         game state → table HTML
    overlays.js       result and help cards
    tileArt.js        SVG tile faces
    input.js          click/keyboard → actions
    drag.js           drag tiles to rearrange your hand
    lobby.js          the "Play with friends" card and room connection
    theme.js          light/dark toggle
    storage.js        safe localStorage
  styles/             CSS split by area; main.css imports the rest
tests/                Vitest tests for core/, game/ and server/
```

### How the layers talk

`core/` is pure functions over count vectors. There are no points or rounds: a hand ends when someone wins or the wall runs out. `game/Game.js` owns all mutable state and calls into `core/` and `bot.js`. It never touches the DOM or the network: it emits `change`, `handstart` and `result` events. Any seat can be a person or a bot (`setBot` swaps them mid-hand), and player actions (`tapTile(seat, i)`, `answerClaim(seat, ...)`, ...) take the seat they come from and are no-ops when the move isn't allowed.

The UI never reads the Game directly. It draws `game.view(seat)`, a plain snapshot of the table as that seat sees it (other hands face down), and sends actions as data (`{ type: "tap", i: 3 }`, see `game/actions.js`). Offline, the local table runs the Game in the page and calls `view(0)`. Online, the server runs it and sends each player their own view over the WebSocket. The same renderer draws both, always with your seat at the bottom.

`Game` takes its timer and RNG as constructor options, so tests can play whole hands deterministically and instantly (see `tests/game.test.js`).

### Tile ids

| Ids   | Tiles                          |
| ----- | ------------------------------ |
| 0–8   | Characters 1–9                 |
| 9–17  | Coins 1–9                      |
| 18–26 | Bamboo 1–9                     |
| 27–30 | Winds East, South, West, North |
| 31–33 | Dragons red, green, white      |

Tests use a compact notation: `parse("123m 456p 789s 11z")` (m characters, p coins, s bamboo, z honors 1–7).
