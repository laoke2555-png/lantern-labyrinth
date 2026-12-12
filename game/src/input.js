// Keyboard and mouse. Held movement keys repeat through the main loop's
// polling (so holding a direction glides tile to tile); discrete actions
// fire on keydown. Mouse clicks hit buttons first, then the maze.

import { PHASE } from './state.js';

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export class Input {
  constructor(canvas, game, renderer, hooks) {
    this.canvas = canvas;
    this.game = game;
    this.renderer = renderer;
    this.hooks = hooks; // { onAction(id), onFirstGesture() }
    this.held = new Set();
    this.lastDir = null;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (this.lastDir === e.code) this.lastDir = null;
    });
    window.addEventListener('blur', () => this.held.clear());
    this.canvas.addEventListener('mousemove', (e) => {
      const p = this.toCanvas(e);
      this.renderer.mouse = p;
      this.renderer.hoverTile = this.renderer.pxToTile(this.game, p.x, p.y);
    });
    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  toCanvas(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
    };
  }

  onKeyDown(e) {
    this.hooks.onFirstGesture();
    const game = this.game;
    if (MOVE_KEYS[e.code]) {
      e.preventDefault();
      if (!e.repeat) {
        this.held.add(e.code);
        this.lastDir = e.code;
        const [dx, dy] = MOVE_KEYS[e.code];
        game.tryStep(dx, dy);
      }
      return;
    }
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (!e.repeat) game.compassPulse(performance.now());
        break;
      case 'KeyC': {
        if (!e.repeat) game.toggleChalk({ x: game.player.x, y: game.player.y });
        break;
      }
      case 'Enter':
        if (!e.repeat) this.hooks.onAction('confirm');
        break;
      case 'KeyP':
      case 'Escape':
        if (!e.repeat) this.hooks.onAction('pause');
        break;
      case 'KeyH':
        if (!e.repeat) this.hooks.onAction('help');
        break;
      case 'KeyR':
        if (!e.repeat && (game.phase === PHASE.PLAYING || game.phase === PHASE.PAUSED)) {
          this.hooks.onAction('restart');
        }
        break;
      case 'KeyM':
        if (!e.repeat) this.hooks.onAction('mute');
        break;
      default:
        break;
    }
  }

  onMouseDown(e) {
    this.hooks.onFirstGesture();
    const p = this.toCanvas(e);
    for (const b of this.renderer.buttons) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        this.hooks.onAction(b.id);
        return;
      }
    }
    const tile = this.renderer.pxToTile(this.game, p.x, p.y);
    if (!tile) return;
    if (e.button === 2) {
      this.game.toggleChalk(tile);
    } else if (e.button === 0) {
      this.game.pathTo(tile);
    }
  }

  // Called each frame: keep walking while a direction is held and the
  // queue has room, which makes held keys feel like gliding.
  poll() {
    if (this.game.phase !== PHASE.PLAYING) return;
    if (!this.lastDir || !this.held.has(this.lastDir)) return;
    if (this.game.moveQueue.length >= 2) return;
    const [dx, dy] = MOVE_KEYS[this.lastDir];
    this.game.tryStep(dx, dy);
  }
}
