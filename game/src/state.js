// Game state and rules: levels, the lantern's oil, keys and the gate,
// stars, braziers, shades, the compass pulse and the score. Rendering
// reads this; input writes to it; nothing here touches the DOM.

import { Maze } from './maze.js';
import { Rng } from './random.js';
import { TUNING, CAMPAIGN_LEVELS, levelSpec } from './config.js';

export const PHASE = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  HELP: 'help',
  LEVEL_DONE: 'level-done',
  VICTORY: 'victory',
};

export class Game {
  constructor(seedText = 'lantern') {
    this.seedText = seedText;
    this.phase = PHASE.TITLE;
    this.level = 1;
    this.totalScore = 0;
    this.totalTimeMs = 0;
    this.totalSteps = 0;
    this.muted = false;
    this.best = loadBest();
    this.events = []; // sound / toast cues drained by main.js
    this.setupLevel(1);
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  setupLevel(level) {
    this.level = level;
    const spec = levelSpec(level);
    this.spec = spec;
    const seed = `${this.seedText}-level-${level}`;
    this.maze = new Maze(spec.cells, seed, spec.braid);
    const rng = new Rng(`${seed}-placement`);

    this.start = { x: 1, y: 1 };
    const far = this.maze.farthestRoom(this.start);
    this.exit = far.tile;
    this.parSteps = far.distance; // refined below, once keys are placed

    const distFromStart = this.maze.distances(this.start);
    const distFromExit = this.maze.distances(this.exit);
    const taken = new Set([key(this.start), key(this.exit)]);
    const roomTiles = [];
    for (let y = 1; y < this.maze.size; y += 2) {
      for (let x = 1; x < this.maze.size; x += 2) roomTiles.push({ x, y });
    }
    const byDetour = [...roomTiles].sort((a, b) => {
      // Prefer tiles that force a detour: far from both ends of the
      // start->exit route, with a little seeded jitter.
      const score = (t) =>
        Math.min(distFromStart[this.maze.idx(t.x, t.y)], distFromExit[this.maze.idx(t.x, t.y)]);
      return score(b) - score(a);
    });
    const place = (count, pool) => {
      const out = [];
      for (const tile of pool) {
        if (out.length >= count) break;
        if (taken.has(key(tile))) continue;
        if (out.some((t) => Math.abs(t.x - tile.x) + Math.abs(t.y - tile.y) < 6)) continue;
        taken.add(key(tile));
        out.push(tile);
      }
      // Relax the spacing rule if the maze is too small to satisfy it.
      for (const tile of pool) {
        if (out.length >= count) break;
        if (taken.has(key(tile))) continue;
        taken.add(key(tile));
        out.push(tile);
      }
      return out;
    };

    this.keyTiles = place(spec.keys, byDetour).map((t) => ({ ...t, taken: false }));
    // Par is the honest route: start -> each key (greedy nearest) -> gate.
    {
      let at = this.start;
      let par = 0;
      const remaining = [...this.keyTiles];
      while (remaining.length > 0) {
        const dist = this.maze.distances(at);
        remaining.sort((a, b) => dist[this.maze.idx(a.x, a.y)] - dist[this.maze.idx(b.x, b.y)]);
        const next = remaining.shift();
        par += dist[this.maze.idx(next.x, next.y)];
        at = next;
      }
      par += this.maze.distances(at)[this.maze.idx(this.exit.x, this.exit.y)];
      this.parSteps = par;
    }
    const shuffled = rng.shuffle(roomTiles);
    this.starTiles = place(spec.stars, shuffled).map((t) => ({ ...t, taken: false }));
    this.braziers = place(spec.braziers, shuffled).map((t) => ({ ...t, lit: false }));
    this.flasks = place(spec.flasks, shuffled).map((t) => ({ ...t, taken: false }));

    this.player = { x: this.start.x, y: this.start.y, px: this.start.x, py: this.start.y, facing: 1 };
    this.moveQueue = [];
    this.moving = null; // {fromX, fromY, toX, toY, t}
    this.keysHeld = 0;
    this.starsHeld = 0;
    this.steps = 0;
    this.timeMs = 0;
    this.oil = TUNING.oilMax;
    this.pulses = TUNING.pulseCharges;
    this.pulsePath = null;
    this.pulseUntil = 0;
    this.chalk = new Set();
    this.explored = new Uint8Array(this.maze.size * this.maze.size);
    this.visible = new Uint8Array(this.maze.size * this.maze.size);
    this.invulnerableUntil = 0;
    this.flashUntil = 0;
    this.toast = null;
    this.shades = [];
    const shadePool = roomTiles.filter(
      (t) => distFromStart[this.maze.idx(t.x, t.y)] > this.maze.size * 0.7 && !taken.has(key(t)),
    );
    for (const tile of rng.shuffle(shadePool).slice(0, spec.shades)) {
      this.shades.push({ x: tile.x, y: tile.y, px: tile.x, py: tile.y, home: { ...tile }, waitMs: rng.range(0, 400) });
    }
    this.shadeRng = new Rng(`${seed}-shades`);
    this.reveal();
  }

  startRun() {
    this.totalScore = 0;
    this.totalTimeMs = 0;
    this.totalSteps = 0;
    this.setupLevel(1);
    this.phase = PHASE.PLAYING;
    this.say('Find the key. The gate is listening.');
    this.emit('start');
  }

  restartLevel() {
    this.setupLevel(this.level);
    this.phase = PHASE.PLAYING;
    this.say('Again, then. Mind the dark.');
    this.emit('restart');
  }

  nextLevel() {
    this.setupLevel(this.level + 1);
    this.phase = PHASE.PLAYING;
    this.say(`Level ${this.level}. The walls lean closer.`);
    this.emit('start');
  }

  say(text, ms = 3400) {
    this.toast = { text, until: performance.now() + ms };
  }

  lanternRadius() {
    const f = Math.max(0, Math.min(1, this.oil / TUNING.oilMax));
    return TUNING.radiusEmpty + (TUNING.radiusFull - TUNING.radiusEmpty) * f;
  }

  // Reveal tiles inside the lantern's radius with a simple line-of-sight
  // walk, so walls cast believable shadows on the explored map.
  reveal() {
    this.visible.fill(0);
    const r = this.lanternRadius();
    const cx = this.player.x;
    const cy = this.player.y;
    const reach = Math.ceil(r);
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (!this.maze.inside(x, y)) continue;
        const d = Math.hypot(x - cx, y - cy);
        if (d > r) continue;
        if (d > 1.2 && !this.hasLineOfSight(cx, cy, x, y)) continue;
        const i = this.maze.idx(x, y);
        this.visible[i] = 1;
        this.explored[i] = 1;
      }
    }
  }

  hasLineOfSight(x0, y0, x1, y1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = Math.round(x0 + (x1 - x0) * t);
      const y = Math.round(y0 + (y1 - y0) * t);
      if (!this.maze.isFloor(x, y)) return false;
    }
    return true;
  }

  exploredFraction() {
    let seen = 0;
    let total = 0;
    for (let i = 0; i < this.explored.length; i++) {
      if (this.maze.tiles[i] === 1) {
        total++;
        if (this.explored[i]) seen++;
      }
    }
    return total === 0 ? 0 : seen / total;
  }

  gateOpen() {
    return this.keysHeld >= this.keyTiles.length;
  }

  // Queue one step in a direction; returns true if the tile is walkable.
  tryStep(dx, dy) {
    if (this.phase !== PHASE.PLAYING) return false;
    const base = this.moving
      ? { x: this.moving.toX, y: this.moving.toY }
      : this.moveQueue.length > 0
        ? this.moveQueue[this.moveQueue.length - 1]
        : this.player;
    const nx = base.x + dx;
    const ny = base.y + dy;
    if (!this.maze.isFloor(nx, ny)) {
      this.emit('bump');
      return false;
    }
    if (this.moveQueue.length < 6) this.moveQueue.push({ x: nx, y: ny });
    return true;
  }

  // Click-to-move: pathfind over floor the player has already seen, so
  // the mouse never reveals what the lantern has not.
  pathTo(tile) {
    if (this.phase !== PHASE.PLAYING) return false;
    if (!this.maze.isFloor(tile.x, tile.y)) return false;
    if (!this.explored[this.maze.idx(tile.x, tile.y)]) return false;
    const from = this.moving ? { x: this.moving.toX, y: this.moving.toY } : this.player;
    const path = this.maze.path(from, tile);
    if (!path || path.length < 2) return false;
    this.moveQueue = path.slice(1, 90);
    this.emit('path');
    return true;
  }

  toggleChalk(tile) {
    const k = key(tile);
    if (this.chalk.has(k)) this.chalk.delete(k);
    else if (this.maze.isFloor(tile.x, tile.y)) {
      this.chalk.add(k);
      this.emit('chalk');
    }
  }

  compassPulse(now) {
    if (this.phase !== PHASE.PLAYING) return;
    if (this.pulses <= 0) {
      this.say('The compass is spent. Trust the chalk.');
      this.emit('denied');
      return;
    }
    const targets = this.keyTiles.filter((t) => !t.taken);
    const goal = targets.length > 0 ? nearest(this.maze, this.player, targets) : this.exit;
    this.pulsePath = this.maze.path(this.player, goal);
    this.pulseUntil = now + TUNING.pulseShowMs;
    this.pulses--;
    this.say(targets.length > 0 ? 'The needle pulls toward a key.' : 'The needle pulls toward the gate.');
    this.emit('pulse');
  }

  update(dtMs, now) {
    if (this.phase !== PHASE.PLAYING) return;
    this.timeMs += dtMs;
    this.oil = Math.max(0, this.oil - (TUNING.oilDrainPerSec * dtMs) / 1000);
    if (this.oil === 0 && !this._oilWarned) {
      this._oilWarned = true;
      this.say('The lantern sputters. Find oil, or a brazier.');
      this.emit('denied');
    }
    if (this.oil > 5) this._oilWarned = false;

    this.updateMovement(dtMs);
    this.updateShades(dtMs, now);
    this.reveal();
  }

  updateMovement(dtMs) {
    if (!this.moving && this.moveQueue.length > 0) {
      const next = this.moveQueue.shift();
      // The queue may be stale after a shade knock; only step to neighbours.
      if (Math.abs(next.x - this.player.x) + Math.abs(next.y - this.player.y) === 1) {
        this.moving = {
          fromX: this.player.x, fromY: this.player.y,
          toX: next.x, toY: next.y, t: 0,
        };
        if (next.x !== this.player.x) this.player.facing = next.x > this.player.x ? 1 : -1;
      } else {
        this.moveQueue = [];
      }
    }
    if (this.moving) {
      this.moving.t += dtMs / TUNING.moveMs;
      const t = Math.min(1, this.moving.t);
      const ease = t * t * (3 - 2 * t);
      this.player.px = this.moving.fromX + (this.moving.toX - this.moving.fromX) * ease;
      this.player.py = this.moving.fromY + (this.moving.toY - this.moving.fromY) * ease;
      if (t >= 1) {
        this.player.x = this.moving.toX;
        this.player.y = this.moving.toY;
        this.player.px = this.player.x;
        this.player.py = this.player.y;
        this.moving = null;
        this.steps++;
        this.emit('step');
        this.onEnterTile();
      }
    }
  }

  onEnterTile() {
    const { x, y } = this.player;
    for (const k of this.keyTiles) {
      if (!k.taken && k.x === x && k.y === y) {
        k.taken = true;
        this.keysHeld++;
        this.emit('key');
        this.say(this.gateOpen() ? 'The last key turns somewhere far away.' : 'A key. The gate wants more.');
      }
    }
    for (const s of this.starTiles) {
      if (!s.taken && s.x === x && s.y === y) {
        s.taken = true;
        this.starsHeld++;
        this.emit('star');
      }
    }
    for (const f of this.flasks) {
      if (!f.taken && f.x === x && f.y === y) {
        f.taken = true;
        this.oil = Math.min(TUNING.oilMax, this.oil + TUNING.flaskOil);
        this.emit('oil');
        this.say('Lamp oil. The light steadies.');
      }
    }
    for (const b of this.braziers) {
      if (b.x === x && b.y === y && this.oil < TUNING.oilMax - 1) {
        b.lit = true;
        this.oil = TUNING.brazierOil;
        this.emit('brazier');
        this.say('The brazier takes the flame. Full lantern.');
      }
    }
    if (x === this.exit.x && y === this.exit.y) {
      if (this.gateOpen()) this.completeLevel();
      else {
        this.say(`The gate is locked. ${this.keyTiles.length - this.keysHeld} key(s) still in the dark.`);
        this.emit('denied');
      }
    }
  }

  updateShades(dtMs, now) {
    for (const shade of this.shades) {
      shade.waitMs -= dtMs;
      // Smooth drift toward the shade's current tile.
      shade.px += (shade.x - shade.px) * Math.min(1, dtMs / 160);
      shade.py += (shade.y - shade.py) * Math.min(1, dtMs / 160);
      if (shade.waitMs > 0) continue;
      shade.waitMs = TUNING.shadeMoveMs;
      const options = this.maze.floorNeighbours(shade.x, shade.y);
      if (options.length === 0) continue;
      // Shades haunt: within 6 tiles they lean toward the lantern light.
      const dist = this.maze.distances(this.player);
      const here = dist[this.maze.idx(shade.x, shade.y)];
      let next;
      if (here >= 0 && here <= 6 && this.shadeRng.chance(0.72)) {
        next = options.reduce((best, o) =>
          dist[this.maze.idx(o.x, o.y)] < dist[this.maze.idx(best.x, best.y)] ? o : best);
      } else {
        next = this.shadeRng.pick(options);
      }
      shade.x = next.x;
      shade.y = next.y;

      if (shade.x === this.player.x && shade.y === this.player.y && now > this.invulnerableUntil) {
        this.timeMs += TUNING.shadePenaltySec * 1000;
        this.invulnerableUntil = now + TUNING.invulnerableMs;
        this.flashUntil = now + 420;
        this.moveQueue = [];
        shade.x = shade.home.x;
        shade.y = shade.home.y;
        shade.px = shade.x;
        shade.py = shade.y;
        this.say(`A shade brushes past. +${TUNING.shadePenaltySec}s.`);
        this.emit('shade');
      }
    }
  }

  levelScore() {
    const seconds = Math.floor(this.timeMs / 1000);
    return Math.max(
      50,
      TUNING.levelScore +
        this.starsHeld * TUNING.starScore +
        this.keysHeld * TUNING.keyScore -
        seconds * 2 -
        Math.floor(this.steps / 2),
    );
  }

  // 1–3 lanterns, judged against the maze's own shortest route.
  lanterns() {
    const stepRatio = this.steps / Math.max(1, this.parSteps);
    const starRatio = this.starsHeld / Math.max(1, this.starTiles.length);
    if (stepRatio <= 1.9 && starRatio >= 0.6) return 3;
    if (stepRatio <= 2.8 || starRatio >= 0.5) return 2;
    return 1;
  }

  completeLevel() {
    const gained = this.levelScore();
    this.totalScore += gained;
    this.totalTimeMs += this.timeMs;
    this.totalSteps += this.steps;
    this.lastResult = {
      level: this.level,
      score: gained,
      lanterns: this.lanterns(),
      timeMs: this.timeMs,
      steps: this.steps,
      stars: this.starsHeld,
      starsTotal: this.starTiles.length,
      explored: this.exploredFraction(),
    };
    this.emit('win');
    if (this.level >= CAMPAIGN_LEVELS && !this._campaignDone) {
      this._campaignDone = true;
      this.phase = PHASE.VICTORY;
      saveBest(this.totalScore, this.totalTimeMs);
      this.best = loadBest();
    } else {
      this.phase = PHASE.LEVEL_DONE;
    }
  }
}

function key(tile) {
  return `${tile.x},${tile.y}`;
}

function nearest(maze, from, targets) {
  const dist = maze.distances(from);
  return targets.reduce((best, t) =>
    dist[maze.idx(t.x, t.y)] < dist[maze.idx(best.x, best.y)] ? t : best);
}

const BEST_KEY = 'lantern-labyrinth-best';

function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveBest(score, timeMs) {
  try {
    const prev = loadBest();
    if (!prev || score > prev.score) {
      localStorage.setItem(BEST_KEY, JSON.stringify({ score, timeMs }));
    }
  } catch {
    // Private mode: the run still counts, it just is not remembered.
  }
}

export function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
