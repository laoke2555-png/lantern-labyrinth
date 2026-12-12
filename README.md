# lantern-labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/laoke2555-png/lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/laoke2555-png/lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Labyrinth** — a maze game by lantern light. Six procedural
labyrinths, one hooded keeper, and a gate that only opens for every
golden key. Your lantern reveals the corridors and the map fills as
you explore; the oil burns down, shades drift toward your light and
steal your time, braziers relight you, and a compass pulse shows the
way when the dark wins. Timed, step-counted, star-scored, with a
1–3 lantern rating judged against each maze's own shortest route.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. No build
step, no network requests, no dependencies — plain canvas and
synthesised WebAudio sound.

Controls: WASD / arrow keys walk, click a lit tile to pathfind,
Space fires a compass pulse, C (or right-click) chalks a mark,
P pauses, R restarts, M mutes, H shows help. Add `?seed=anything`
to the URL for a different set of labyrinths.

## Layout

- `game/index.html` — the page and its frame
- `game/src/config.js` — palette, level table, tuning
- `game/src/random.js` — seeded RNG (every maze is reproducible)
- `game/src/maze.js` — generation (backtracker + braid), BFS paths
- `game/src/state.js` — rules: oil, keys, gate, shades, score
- `game/src/render.js` — all canvas drawing, HUD and minimap
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised sound, no audio files
- `game/src/shots.js` — deterministic screenshot states
- `main.ts` — hands `game/` + `screenshots/` in with a dossier

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
