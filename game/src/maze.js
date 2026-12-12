// Maze generation and graph queries.
//
// The maze lives on a tile grid of (2*cells+1) squares. Odd coordinates
// are rooms, even coordinates are wall or carved passage. Generation is
// a recursive-backtracker over rooms, then a light "braid" pass knocks
// through a few dead ends so the labyrinth has loops worth choosing
// between — a wrong turn should cost time, not trap you in a tree.

import { Rng } from './random.js';

export const TILE = { WALL: 0, FLOOR: 1 };
export const DIRS = [
  { x: 1, y: 0, name: 'east' },
  { x: -1, y: 0, name: 'west' },
  { x: 0, y: 1, name: 'south' },
  { x: 0, y: -1, name: 'north' },
];

export class Maze {
  constructor(cells, seed, braid) {
    this.cells = cells;
    this.size = cells * 2 + 1;
    this.tiles = new Uint8Array(this.size * this.size); // all WALL
    this.rng = new Rng(seed);
    this.carve();
    this.braid(braid);
  }

  idx(x, y) {
    return y * this.size + x;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  isFloor(x, y) {
    return this.inside(x, y) && this.tiles[this.idx(x, y)] === TILE.FLOOR;
  }

  set(x, y, value) {
    this.tiles[this.idx(x, y)] = value;
  }

  carve() {
    const { cells, rng } = this;
    const visited = new Uint8Array(cells * cells);
    const stack = [{ cx: 0, cy: 0 }];
    visited[0] = 1;
    this.set(1, 1, TILE.FLOOR);
    while (stack.length > 0) {
      const cur = stack[stack.length - 1];
      const options = [];
      for (const d of DIRS) {
        const nx = cur.cx + d.x;
        const ny = cur.cy + d.y;
        if (nx < 0 || ny < 0 || nx >= cells || ny >= cells) continue;
        if (visited[ny * cells + nx]) continue;
        options.push({ nx, ny, d });
      }
      if (options.length === 0) {
        stack.pop();
        continue;
      }
      const { nx, ny, d } = rng.pick(options);
      // Knock through the wall tile between the two rooms.
      this.set(cur.cx * 2 + 1 + d.x, cur.cy * 2 + 1 + d.y, TILE.FLOOR);
      this.set(nx * 2 + 1, ny * 2 + 1, TILE.FLOOR);
      visited[ny * cells + nx] = 1;
      stack.push({ cx: nx, cy: ny });
    }
  }

  // Open a fraction of dead ends into loops.
  braid(fraction) {
    const deadEnds = [];
    for (let y = 1; y < this.size - 1; y += 2) {
      for (let x = 1; x < this.size - 1; x += 2) {
        if (this.floorNeighbours(x, y).length === 1) deadEnds.push({ x, y });
      }
    }
    for (const end of this.rng.shuffle(deadEnds)) {
      if (!this.rng.chance(fraction)) continue;
      const walls = DIRS.filter((d) => {
        const wx = end.x + d.x;
        const wy = end.y + d.y;
        const bx = end.x + d.x * 2;
        const by = end.y + d.y * 2;
        return this.inside(bx, by) && !this.isFloor(wx, wy) && this.isFloor(bx, by);
      });
      if (walls.length === 0) continue;
      const d = this.rng.pick(walls);
      this.set(end.x + d.x, end.y + d.y, TILE.FLOOR);
    }
  }

  floorNeighbours(x, y) {
    const out = [];
    for (const d of DIRS) {
      if (this.isFloor(x + d.x, y + d.y)) out.push({ x: x + d.x, y: y + d.y });
    }
    return out;
  }

  floorTiles() {
    const out = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.isFloor(x, y)) out.push({ x, y });
      }
    }
    return out;
  }

  // Breadth-first distances from a tile over floor. -1 = unreachable.
  distances(from) {
    const dist = new Int32Array(this.size * this.size).fill(-1);
    const queue = [from];
    dist[this.idx(from.x, from.y)] = 0;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      const d0 = dist[this.idx(cur.x, cur.y)];
      for (const n of this.floorNeighbours(cur.x, cur.y)) {
        if (dist[this.idx(n.x, n.y)] !== -1) continue;
        dist[this.idx(n.x, n.y)] = d0 + 1;
        queue.push(n);
      }
    }
    return dist;
  }

  // Shortest floor path from -> to, inclusive, or null.
  path(from, to) {
    if (!this.isFloor(to.x, to.y)) return null;
    const prev = new Int32Array(this.size * this.size).fill(-2);
    const queue = [from];
    prev[this.idx(from.x, from.y)] = -1;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur.x === to.x && cur.y === to.y) break;
      for (const n of this.floorNeighbours(cur.x, cur.y)) {
        if (prev[this.idx(n.x, n.y)] !== -2) continue;
        prev[this.idx(n.x, n.y)] = this.idx(cur.x, cur.y);
        queue.push(n);
      }
    }
    if (prev[this.idx(to.x, to.y)] === -2) return null;
    const out = [];
    let at = this.idx(to.x, to.y);
    while (at !== -1) {
      out.push({ x: at % this.size, y: Math.floor(at / this.size) });
      at = prev[at];
    }
    return out.reverse();
  }

  // The room tile farthest (by corridor distance) from `from`.
  farthestRoom(from) {
    const dist = this.distances(from);
    let best = from;
    let bestD = -1;
    for (let y = 1; y < this.size; y += 2) {
      for (let x = 1; x < this.size; x += 2) {
        const d = dist[this.idx(x, y)];
        if (d > bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
    return { tile: best, distance: bestD };
  }
}
