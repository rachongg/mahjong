# Mahjong

A cozy four-player Hong Kong–style mahjong game in the browser. You play against three cat bots: Mochi, Tofu and Biscuit.

## Getting started

Requires Node 20+.

```sh
npm install
npm run dev       # start the dev server with hot reload
```

| Command           | What it does                                    |
| ----------------- | ----------------------------------------------- |
| `npm run dev`     | Dev server at http://localhost:5173             |
| `npm test`        | Run the unit tests once (`test:watch` to watch) |
| `npm run lint`    | ESLint                                          |
| `npm run format`  | Prettier, writes changes                        |
| `npm run build`   | Production build into `dist/`                   |
| `npm run preview` | Serve the production build                      |
| `npm run check`   | Lint + test + build, what CI runs               |

The build uses relative paths, so `dist/` can be hosted from any static host or subfolder.

## Project layout

```
index.html            page markup (header, table, overlays)
public/cat.png        avatar, copied as-is into the build
src/
  main.js             entry point: creates the Game and wires it to the UI
  core/               pure rules, no state, no DOM
    tiles.js          tile ids 0–33, names, helpers
    shanten.js        tiles-from-ready and hand decompositions
    scoring.js        fan evaluation and payments
    wall.js           shuffled wall (injectable RNG)
  game/               state and turn flow, no DOM
    Game.js           the engine: deal, draw, discard, claims, win; emits events
    bot.js            bot discard and claim decisions
    config.js         players, timings, phases
  ui/                 everything that touches the DOM
    render.js         game state → table HTML
    overlays.js       result and help cards
    tileArt.js        SVG tile faces
    input.js          click/keyboard → Game actions
    theme.js          light/dark toggle
    storage.js        safe localStorage
  styles/             CSS split by area; main.css imports the rest
tests/                Vitest unit tests for core/ and game/
```

### How the layers talk

`core/` is pure functions over count vectors. `game/Game.js` owns all mutable state and calls into `core/` and `bot.js`. It never touches the DOM: it emits `change`, `handstart` and `result` events, and `main.js` subscribes the renderer to them. The UI calls public actions on the game (`tapTile`, `answerClaim`, `declareSelfDraw`, ...), which are no-ops when the move isn't allowed.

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
