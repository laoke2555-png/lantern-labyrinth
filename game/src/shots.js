// Deterministic screenshot states (?shot=play|title|deep|done&seed=…).
// Each state drives the real game objects — walking the real corridors,
// revealing the real map — so a capture is the game itself mid-run,
// never a mock-up. The clock is frozen by main.js in shot mode.

import { PHASE } from './state.js';

// Walk the player along a real corridor path, revealing as we go.
function walkAlong(game, path, steps) {
  let walked = 0;
  for (const tile of path) {
    if (walked >= steps) break;
    if (tile.x !== game.player.x || tile.y !== game.player.y) game.steps++;
    game.player.x = tile.x;
    game.player.y = tile.y;
    game.player.px = tile.x;
    game.player.py = tile.y;
    game.reveal();
    walked++;
  }
  return walked;
}

function collectNear(game) {
  for (const s of game.starTiles) {
    if (game.explored[game.maze.idx(s.x, s.y)] && game.starsHeld < 2) {
      s.taken = true;
      game.starsHeld++;
    }
  }
}

export function applyShot(game, shot) {
  const now = performance.now();
  if (shot === 'title') {
    game.phase = PHASE.TITLE;
    return;
  }

  if (shot === 'play') {
    // Level 1 with the key in hand and the gate open: maze, glowing
    // EXIT, half-filled map, timer and steps all read in one frame,
    // compass pulse lit toward the way out.
    game.setupLevel(1);
    game.phase = PHASE.PLAYING;
    const key = game.keyTiles[0];
    walkAlong(game, game.maze.path(game.player, key), 9999);
    key.taken = true;
    game.keysHeld = 1;
    const onward = game.maze.path(game.player, game.exit);
    // Walk until the gate itself enters the lantern light, then stop
    // a few tiles short so the EXIT still beckons across the frame.
    let walked = 0;
    while (
      walked < onward.length - 4 &&
      !game.explored[game.maze.idx(game.exit.x, game.exit.y)]
    ) {
      walked += walkAlong(game, onward.slice(walked, walked + 1), 1);
    }
    collectNear(game);
    game.timeMs = 75400;
    game.oil = 68;
    game.pulses = 2;
    game.compassPulse(now + 60 * 60 * 1000); // frozen clock: keep it lit
    game.pulseUntil = now + 60 * 60 * 1000;
    game.toast = { text: 'The needle pulls toward the gate.', until: now + 60 * 60 * 1000 };
    game.reveal();
    return;
  }

  if (shot === 'deep') {
    // Level 4: bigger maze, one key held, gate still locked, a shade
    // visible at the lantern's edge.
    game.setupLevel(4);
    game.phase = PHASE.PLAYING;
    game.totalScore = 1180;
    const key = game.keyTiles[0];
    walkAlong(game, game.maze.path(game.player, key), 9999);
    key.taken = true;
    game.keysHeld = 1;
    const onward = game.maze.path(game.player, game.keyTiles[1]);
    walkAlong(game, onward, Math.floor(onward.length * 0.45));
    collectNear(game);
    if (game.shades.length > 0) {
      // A shade three tiles behind, inside the lantern's edge.
      const back = game.maze.path(game.player, key);
      const spot = back[Math.min(back.length - 1, 3)];
      game.shades[0].x = spot.x;
      game.shades[0].y = spot.y;
      game.shades[0].px = spot.x;
      game.shades[0].py = spot.y;
    }
    game.timeMs = 142800;
    game.oil = 41;
    game.pulses = 1;
    game.toast = { text: 'A key. The gate wants more.', until: now + 60 * 60 * 1000 };
    game.reveal();
    return;
  }

  if (shot === 'done') {
    // The level-complete card over the escaped maze.
    game.setupLevel(3);
    game.phase = PHASE.PLAYING;
    for (const k of game.keyTiles) k.taken = true;
    game.keysHeld = game.keyTiles.length;
    walkAlong(game, game.maze.path(game.player, game.exit), 9999);
    collectNear(game);
    game.starsHeld = 5;
    game.timeMs = 118400;
    game.oil = 57;
    game.completeLevel();
    return;
  }
}
