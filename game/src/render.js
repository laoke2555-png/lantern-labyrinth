// All drawing: the labyrinth by lantern light, the side panel with its
// filling map, and the title / pause / result overlays. Pure canvas,
// no images — every sprite is shapes, gradients and a seeded speckle.

import { VIEW, PALETTE, TUNING, CONTROLS_TEXT, CAMPAIGN_LEVELS } from './config.js';
import { PHASE, formatTime } from './state.js';

const P = PALETTE;

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buttons = [];
    this.hoverTile = null;
  }

  tileSize(game) {
    return VIEW.mazeSize / game.maze.size;
  }

  tileToPx(game, tx, ty) {
    const t = this.tileSize(game);
    return { x: VIEW.mazeX + (tx + 0.5) * t, y: VIEW.mazeY + (ty + 0.5) * t, t };
  }

  pxToTile(game, px, py) {
    const t = this.tileSize(game);
    const x = Math.floor((px - VIEW.mazeX) / t);
    const y = Math.floor((py - VIEW.mazeY) / t);
    if (!game.maze.inside(x, y)) return null;
    return { x, y };
  }

  draw(game, now) {
    const { ctx } = this;
    this.buttons = [];
    ctx.fillStyle = P.ink;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    this.drawBackdrop(now);
    this.drawMaze(game, now);
    this.drawPanel(game, now);
    if (game.phase === PHASE.TITLE) this.drawTitle(game, now);
    if (game.phase === PHASE.PAUSED) this.drawOverlay(game, 'Paused', 'The lantern waits with you.', [
      { id: 'resume', label: 'Resume  (P)' },
      { id: 'restart', label: 'Restart level  (R)' },
    ]);
    if (game.phase === PHASE.HELP) this.drawHelp(game);
    if (game.phase === PHASE.LEVEL_DONE) this.drawLevelDone(game, now);
    if (game.phase === PHASE.VICTORY) this.drawVictory(game, now);
    if (now < game.flashUntil) {
      ctx.fillStyle = 'rgba(139,127,212,0.28)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  drawBackdrop(now) {
    const { ctx } = this;
    const g = ctx.createRadialGradient(400, 380, 80, 400, 380, 900);
    g.addColorStop(0, '#1a2947');
    g.addColorStop(1, P.ink);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Dust motes drifting in the dark.
    ctx.fillStyle = 'rgba(242,228,196,0.5)';
    for (let i = 0; i < 70; i++) {
      const x = (hash2(i, 7) * VIEW.width + now * 0.004 * (0.4 + hash2(i, 9))) % VIEW.width;
      const y = (hash2(i, 13) * VIEW.height + Math.sin(now / 2400 + i) * 8 + VIEW.height) % VIEW.height;
      ctx.globalAlpha = 0.05 + hash2(i, 21) * 0.12;
      ctx.beginPath();
      ctx.arc(x, y, 1 + hash2(i, 31) * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawMaze(game, now) {
    const { ctx } = this;
    const { maze } = game;
    const t = this.tileSize(game);
    const titleBackdrop = game.phase === PHASE.TITLE;

    ctx.save();
    roundRect(ctx, VIEW.mazeX - 6, VIEW.mazeY - 6, VIEW.mazeSize + 12, VIEW.mazeSize + 12, 18);
    ctx.fillStyle = '#0a1120';
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    roundRect(ctx, VIEW.mazeX, VIEW.mazeY, VIEW.mazeSize, VIEW.mazeSize, 12);
    ctx.clip();

    for (let y = 0; y < maze.size; y++) {
      for (let x = 0; x < maze.size; x++) {
        const i = maze.idx(x, y);
        const explored = titleBackdrop || game.explored[i] === 1;
        const visible = titleBackdrop || game.visible[i] === 1;
        const px = VIEW.mazeX + x * t;
        const py = VIEW.mazeY + y * t;
        const dist = Math.hypot(x - game.player.px, y - game.player.py);
        const light = titleBackdrop ? 0.55 : Math.max(0, 1 - dist / (game.lanternRadius() + 1.5));

        if (maze.isFloor(x, y)) {
          ctx.fillStyle = !explored ? P.floorDark : visible ? mix(P.floorSeen, P.floorLit, light) : P.floorSeen;
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
          if (explored) {
            // Worn stone speckle, seeded per tile so it never shimmers.
            ctx.fillStyle = 'rgba(242,228,196,0.10)';
            for (let s = 0; s < 3; s++) {
              const sx = px + hash2(x * 3 + s, y) * t;
              const sy = py + hash2(x, y * 3 + s) * t;
              ctx.fillRect(sx, sy, 2, 2);
            }
            ctx.strokeStyle = 'rgba(10,17,32,0.35)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, t - 1, t - 1);
          }
        } else {
          // Walls read as raised ink-blue blocks; unexplored ones are
          // barely-there silhouettes so the maze shape teases, not tells.
          if (!explored) {
            ctx.fillStyle = '#0c1425';
            ctx.fillRect(px, py, t + 0.5, t + 0.5);
            continue;
          }
          const shade = visible ? light : 0.18;
          ctx.fillStyle = mix(P.wallFace, P.wallTop, shade);
          ctx.fillRect(px, py, t + 0.5, t + 0.5);
          // Bevel: lit top edge, shadowed foot, so wall runs read as
          // one carved mass instead of a grid of separate blocks.
          ctx.fillStyle = `rgba(150,185,240,${0.08 + shade * 0.20})`;
          ctx.fillRect(px, py, t + 0.5, Math.max(2, t * 0.16));
          ctx.fillStyle = 'rgba(4,8,18,0.35)';
          ctx.fillRect(px, py + t - Math.max(2, t * 0.14), t + 0.5, Math.max(2, t * 0.14));
          if (hash2(x, y * 7) > 0.72) {
            ctx.fillStyle = 'rgba(242,228,196,0.16)';
            ctx.beginPath();
            ctx.arc(px + t * (0.3 + hash2(x, y) * 0.4), py + t * 0.62, Math.max(1.2, t * 0.05), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    if (this.hoverTile && game.phase === PHASE.PLAYING) {
      const h = this.hoverTile;
      if (maze.isFloor(h.x, h.y) && game.explored[maze.idx(h.x, h.y)]) {
        ctx.strokeStyle = 'rgba(255,217,122,0.85)';
        ctx.lineWidth = 2;
        roundRect(ctx, VIEW.mazeX + h.x * t + 2, VIEW.mazeY + h.y * t + 2, t - 4, t - 4, 5);
        ctx.stroke();
      }
    }

    this.drawPulsePath(game, now);
    for (const mark of game.chalk) {
      const [x, y] = mark.split(',').map(Number);
      if (!game.explored[maze.idx(x, y)]) continue;
      const c = this.tileToPx(game, x, y);
      ctx.strokeStyle = 'rgba(242,228,196,0.9)';
      ctx.lineWidth = Math.max(2, t * 0.09);
      ctx.lineCap = 'round';
      const r = t * 0.22;
      ctx.beginPath();
      ctx.moveTo(c.x - r, c.y - r);
      ctx.lineTo(c.x + r, c.y + r);
      ctx.moveTo(c.x + r, c.y - r);
      ctx.lineTo(c.x - r, c.y + r);
      ctx.stroke();
    }

    for (const b of game.braziers) if (this.seen(game, b)) this.drawBrazier(game, b, now);
    for (const f of game.flasks) if (!f.taken && this.seen(game, f)) this.drawFlask(game, f, now);
    for (const s of game.starTiles) if (!s.taken && this.seen(game, s)) this.drawStar(game, s, now);
    for (const k of game.keyTiles) if (!k.taken && this.seen(game, k)) this.drawKey(game, k, now);
    if (this.seen(game, game.exit) || titleBackdrop) this.drawGate(game, now);
    for (const shade of game.shades) {
      if (game.visible[maze.idx(Math.round(shade.px), Math.round(shade.py))] || titleBackdrop) {
        this.drawShade(game, shade, now);
      }
    }
    this.drawPlayer(game, now);

    // Lantern glow over everything, then a soft vignette.
    const pc = this.tileToPx(game, game.player.px, game.player.py);
    const glowR = game.lanternRadius() * t * 1.25;
    const glow = ctx.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, glowR);
    glow.addColorStop(0, 'rgba(255,190,90,0.20)');
    glow.addColorStop(0.55, 'rgba(255,160,70,0.07)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(VIEW.mazeX, VIEW.mazeY, VIEW.mazeSize, VIEW.mazeSize);

    ctx.restore();

    if (game.toast && now < game.toast.until && game.phase === PHASE.PLAYING) {
      this.drawToast(game.toast.text);
    }
  }

  seen(game, tile) {
    return game.explored[game.maze.idx(tile.x, tile.y)] === 1;
  }

  drawPulsePath(game, now) {
    if (!game.pulsePath || now > game.pulseUntil) return;
    const { ctx } = this;
    const fade = Math.min(1, (game.pulseUntil - now) / 600);
    game.pulsePath.forEach((tile, i) => {
      if (i === 0) return;
      const c = this.tileToPx(game, tile.x, tile.y);
      const pulse = 0.65 + 0.35 * Math.sin(now / 160 - i * 0.7);
      ctx.globalAlpha = fade * pulse;
      ctx.fillStyle = P.goldBright;
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(2.4, c.t * 0.13), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  drawBrazier(game, b, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, b.x, b.y);
    const t = c.t;
    ctx.fillStyle = '#4a3421';
    ctx.beginPath();
    ctx.moveTo(c.x - t * 0.3, c.y + t * 0.08);
    ctx.lineTo(c.x + t * 0.3, c.y + t * 0.08);
    ctx.lineTo(c.x + t * 0.18, c.y + t * 0.34);
    ctx.lineTo(c.x - t * 0.18, c.y + t * 0.34);
    ctx.closePath();
    ctx.fill();
    const flicker = Math.sin(now / 90 + b.x * 3 + b.y) * 0.08;
    const flameH = t * (0.42 + flicker);
    const grad = ctx.createRadialGradient(c.x, c.y - flameH * 0.4, 1, c.x, c.y, t * 0.75);
    grad.addColorStop(0, 'rgba(255,220,140,0.95)');
    grad.addColorStop(0.45, 'rgba(255,122,60,0.75)');
    grad.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - flameH);
    ctx.quadraticCurveTo(c.x + t * 0.26, c.y - flameH * 0.25, c.x + t * 0.16, c.y + t * 0.06);
    ctx.quadraticCurveTo(c.x, c.y + t * 0.16, c.x - t * 0.16, c.y + t * 0.06);
    ctx.quadraticCurveTo(c.x - t * 0.26, c.y - flameH * 0.25, c.x, c.y - flameH);
    ctx.fill();
  }

  drawFlask(game, f, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, f.x, f.y);
    const t = c.t;
    const bob = Math.sin(now / 500 + f.x) * t * 0.04;
    ctx.fillStyle = 'rgba(46,196,182,0.25)';
    ctx.beginPath();
    ctx.arc(c.x, c.y + bob, t * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.teal;
    roundRect(ctx, c.x - t * 0.14, c.y - t * 0.1 + bob, t * 0.28, t * 0.34, t * 0.1);
    ctx.fill();
    ctx.fillStyle = '#0f4f47';
    ctx.fillRect(c.x - t * 0.07, c.y - t * 0.24 + bob, t * 0.14, t * 0.16);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(c.x - t * 0.08, c.y - t * 0.02 + bob, t * 0.06, t * 0.18);
  }

  drawStar(game, s, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, s.x, s.y);
    const t = c.t;
    const tw = 0.85 + 0.15 * Math.sin(now / 280 + s.x * 2 + s.y);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.sin(now / 900 + s.x) * 0.25);
    ctx.fillStyle = 'rgba(255,233,163,0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, t * 0.36 * tw, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.star;
    starPath(ctx, 0, 0, t * 0.27 * tw, t * 0.12 * tw);
    ctx.fill();
    ctx.restore();
  }

  drawKey(game, k, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, k.x, k.y);
    const t = c.t;
    const bob = Math.sin(now / 420 + k.y) * t * 0.06;
    ctx.fillStyle = 'rgba(255,201,60,0.30)';
    ctx.beginPath();
    ctx.arc(c.x, c.y + bob, t * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = P.key;
    ctx.lineWidth = Math.max(2.4, t * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c.x - t * 0.14, c.y + bob, t * 0.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.x - t * 0.02, c.y + bob);
    ctx.lineTo(c.x + t * 0.3, c.y + bob);
    ctx.moveTo(c.x + t * 0.2, c.y + bob);
    ctx.lineTo(c.x + t * 0.2, c.y + t * 0.16 + bob);
    ctx.moveTo(c.x + t * 0.3, c.y + bob);
    ctx.lineTo(c.x + t * 0.3, c.y + t * 0.2 + bob);
    ctx.stroke();
  }

  drawGate(game, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, game.exit.x, game.exit.y);
    const t = c.t;
    const open = game.gateOpen();
    const pulse = 0.7 + 0.3 * Math.sin(now / 380);
    ctx.fillStyle = open ? `rgba(46,196,182,${0.32 * pulse})` : 'rgba(229,72,77,0.20)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, t * 0.85, 0, Math.PI * 2);
    ctx.fill();
    // Stone arch.
    ctx.fillStyle = '#5a6f9c';
    roundRect(ctx, c.x - t * 0.42, c.y - t * 0.46, t * 0.16, t * 0.92, 3);
    ctx.fill();
    roundRect(ctx, c.x + t * 0.26, c.y - t * 0.46, t * 0.16, t * 0.92, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.x, c.y - t * 0.3, t * 0.42, Math.PI, 0);
    ctx.lineTo(c.x + t * 0.42, c.y - t * 0.14);
    ctx.arc(c.x, c.y - t * 0.3, t * 0.26, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    // Doorway light / locked door.
    if (open) {
      const grad = ctx.createLinearGradient(c.x, c.y - t * 0.5, c.x, c.y + t * 0.46);
      grad.addColorStop(0, '#b8fff4');
      grad.addColorStop(1, P.tealDeep);
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = '#3a2c1c';
    }
    ctx.beginPath();
    ctx.moveTo(c.x - t * 0.26, c.y + t * 0.46);
    ctx.lineTo(c.x - t * 0.26, c.y - t * 0.28);
    ctx.arc(c.x, c.y - t * 0.28, t * 0.26, Math.PI, 0);
    ctx.lineTo(c.x + t * 0.26, c.y + t * 0.46);
    ctx.closePath();
    ctx.fill();
    if (!open) {
      ctx.strokeStyle = P.key;
      ctx.lineWidth = Math.max(2, t * 0.07);
      ctx.beginPath();
      ctx.arc(c.x, c.y - t * 0.02, t * 0.11, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = P.key;
      roundRect(ctx, c.x - t * 0.14, c.y - t * 0.02, t * 0.28, t * 0.26, 3);
      ctx.fill();
      ctx.fillStyle = '#3a2c1c';
      ctx.beginPath();
      ctx.arc(c.x, c.y + t * 0.09, t * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    // Label so the goal is unmistakable in a still frame.
    ctx.font = `700 ${Math.max(11, t * 0.34)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = open ? '#b8fff4' : P.paper;
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 5;
    ctx.fillText(open ? 'EXIT' : 'GATE', c.x, c.y - t * 0.62);
    ctx.shadowBlur = 0;
  }

  drawShade(game, shade, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, shade.px, shade.py);
    const t = c.t;
    const sway = Math.sin(now / 340 + shade.home.x) * t * 0.05;
    ctx.fillStyle = 'rgba(139,127,212,0.20)';
    ctx.beginPath();
    ctx.arc(c.x + sway, c.y, t * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(38,32,72,0.92)';
    ctx.beginPath();
    ctx.moveTo(c.x + sway, c.y - t * 0.42);
    ctx.quadraticCurveTo(c.x + t * 0.34 + sway, c.y - t * 0.3, c.x + t * 0.3 + sway, c.y + t * 0.3);
    // Tattered hem.
    for (let i = 0; i < 4; i++) {
      const hx = c.x + t * 0.3 - (i + 0.5) * t * 0.15 + sway;
      ctx.lineTo(hx, c.y + t * (0.42 + (i % 2) * 0.1));
      ctx.lineTo(hx - t * 0.075, c.y + t * 0.3);
    }
    ctx.quadraticCurveTo(c.x - t * 0.34 + sway, c.y - t * 0.3, c.x + sway, c.y - t * 0.42);
    ctx.fill();
    ctx.fillStyle = '#cfc6ff';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(c.x + sway + side * t * 0.12, c.y - t * 0.14, Math.max(1.6, t * 0.055), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPlayer(game, now) {
    const { ctx } = this;
    const c = this.tileToPx(game, game.player.px, game.player.py);
    const t = c.t;
    const walking = game.moving !== null;
    const bob = walking ? Math.abs(Math.sin(now / 70)) * t * 0.05 : Math.sin(now / 600) * t * 0.02;
    const blink = now < game.invulnerableUntil && Math.floor(now / 110) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + t * 0.4, t * 0.3, t * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    ctx.fillStyle = '#b3542e';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - t * 0.44 - bob);
    ctx.quadraticCurveTo(c.x + t * 0.36, c.y - t * 0.2 - bob, c.x + t * 0.3, c.y + t * 0.38);
    ctx.quadraticCurveTo(c.x, c.y + t * 0.28, c.x - t * 0.3, c.y + t * 0.38);
    ctx.quadraticCurveTo(c.x - t * 0.36, c.y - t * 0.2 - bob, c.x, c.y - t * 0.44 - bob);
    ctx.fill();
    ctx.fillStyle = '#8f3f20';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - t * 0.44 - bob);
    ctx.quadraticCurveTo(c.x + t * 0.36, c.y - t * 0.2 - bob, c.x + t * 0.3, c.y + t * 0.38);
    ctx.quadraticCurveTo(c.x + t * 0.08, c.y + t * 0.3, c.x + t * 0.05, c.y - t * 0.1);
    ctx.closePath();
    ctx.fill();
    // Hood and face.
    ctx.fillStyle = '#d97b45';
    ctx.beginPath();
    ctx.arc(c.x, c.y - t * 0.26 - bob, t * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c99a';
    ctx.beginPath();
    ctx.arc(c.x + game.player.facing * t * 0.03, c.y - t * 0.22 - bob, t * 0.155, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1c10';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(c.x + side * t * 0.06 + game.player.facing * t * 0.03, c.y - t * 0.24 - bob, Math.max(1.3, t * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
    // The lantern, held out toward the facing side.
    const lx = c.x + game.player.facing * t * 0.42;
    const ly = c.y + t * 0.08 - bob + Math.sin(now / 300) * t * 0.02;
    ctx.strokeStyle = '#5a3a1c';
    ctx.lineWidth = Math.max(2, t * 0.06);
    ctx.beginPath();
    ctx.moveTo(c.x + game.player.facing * t * 0.16, c.y - bob);
    ctx.lineTo(lx, ly - t * 0.16);
    ctx.stroke();
    const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, t * 0.42);
    flame.addColorStop(0, 'rgba(255,236,170,1)');
    flame.addColorStop(0.5, 'rgba(255,180,80,0.55)');
    flame.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.arc(lx, ly, t * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a2c1c';
    ctx.lineWidth = Math.max(1.6, t * 0.05);
    roundRect(ctx, lx - t * 0.11, ly - t * 0.15, t * 0.22, t * 0.3, 3);
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath();
    ctx.ellipse(lx, ly + t * 0.02, t * 0.055, t * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawToast(text) {
    const { ctx } = this;
    ctx.font = 'italic 600 19px Georgia, serif';
    const w = ctx.measureText(text).width + 44;
    const x = VIEW.mazeX + (VIEW.mazeSize - w) / 2;
    const y = VIEW.mazeY + VIEW.mazeSize - 58;
    ctx.fillStyle = 'rgba(10,17,32,0.88)';
    roundRect(ctx, x, y, w, 40, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,185,66,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = P.paper;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIEW.mazeX + VIEW.mazeSize / 2, y + 21);
    ctx.textBaseline = 'alphabetic';
  }

  drawPanel(game, now) {
    const { ctx } = this;
    const x = VIEW.panelX;
    const w = VIEW.panelW;
    ctx.fillStyle = 'rgba(19,31,56,0.92)';
    roundRect(ctx, x, VIEW.mazeY - 6, w, VIEW.mazeSize + 12, 18);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    let y = VIEW.mazeY + 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = P.goldBright;
    ctx.font = '700 27px Georgia, serif';
    ctx.fillText('Lantern Labyrinth', x + 24, y);
    y += 24;
    ctx.fillStyle = P.paperDim;
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText('Carry the light. Earn the way out.', x + 24, y);

    y += 30;
    const stat = (label, value, sx) => {
      ctx.fillStyle = P.paperDim;
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText(label, sx, y);
      ctx.fillStyle = P.paper;
      ctx.font = '700 26px Georgia, serif';
      ctx.fillText(value, sx, y + 28);
    };
    stat('LEVEL', `${game.level} / ${CAMPAIGN_LEVELS}`, x + 24);
    stat('TIME', formatTime(game.timeMs), x + 140);
    stat('STEPS', String(game.steps), x + 250);
    stat('SCORE', String(game.totalScore + (game.phase === PHASE.PLAYING ? game.levelScore() : 0)), x + 340);
    y += 58;

    // Lantern oil bar.
    ctx.fillStyle = P.paperDim;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('LANTERN OIL', x + 24, y);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(game.oil)}%`, x + w - 24, y);
    ctx.textAlign = 'left';
    y += 8;
    ctx.fillStyle = '#0a1120';
    roundRect(ctx, x + 24, y, w - 48, 16, 8);
    ctx.fill();
    const oilFrac = game.oil / TUNING.oilMax;
    const oilGrad = ctx.createLinearGradient(x + 24, 0, x + w - 24, 0);
    oilGrad.addColorStop(0, P.ember);
    oilGrad.addColorStop(1, P.goldBright);
    ctx.fillStyle = oilFrac < 0.22 && Math.floor(now / 300) % 2 === 0 ? P.danger : oilGrad;
    if (oilFrac > 0.01) {
      roundRect(ctx, x + 24, y, (w - 48) * oilFrac, 16, 8);
      ctx.fill();
    }
    y += 42;

    // Keys, stars, pulses.
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = P.paper;
    const keyText = `Keys  ${'●'.repeat(game.keysHeld)}${'○'.repeat(Math.max(0, game.keyTiles.length - game.keysHeld))}  ${game.keysHeld}/${game.keyTiles.length}${game.gateOpen() ? '  — gate open!' : ''}`;
    ctx.fillText(keyText, x + 24, y);
    ctx.fillStyle = game.gateOpen() ? P.teal : P.paperDim;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(game.gateOpen() ? 'The EXIT glows teal. Run for it.' : 'The gate stays locked without every key.', x + 24, y + 22);
    y += 54;
    ctx.fillStyle = P.paper;
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(`Stars  ${game.starsHeld}/${game.starTiles.length}`, x + 24, y);
    ctx.fillText(`Compass pulses  ${'◆'.repeat(game.pulses)}${'◇'.repeat(Math.max(0, TUNING.pulseCharges - game.pulses))}`, x + 190, y);
    y += 30;

    // Minimap.
    const mapSize = 300;
    const mapX = x + (w - mapSize) / 2;
    ctx.fillStyle = P.paperDim;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`MAP — ${Math.round(game.exploredFraction() * 100)}% EXPLORED`, x + w / 2, y);
    ctx.textAlign = 'left';
    y += 10;
    this.drawMinimap(game, mapX, y, mapSize, now);
    y += mapSize + 26;

    ctx.fillStyle = P.paperDim;
    ctx.font = '14px system-ui, sans-serif';
    const hints = [
      'WASD / arrows walk · click a lit tile to pathfind',
      'Space: compass pulse · C: chalk · P: pause · H: help',
      'Braziers refill oil. Shades cost you 8 seconds.',
    ];
    for (const line of hints) {
      ctx.fillText(line, x + 24, y);
      y += 21;
    }
    if (game.best) {
      ctx.fillStyle = P.gold;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`Best campaign: ${game.best.score} pts in ${formatTime(game.best.timeMs)}`, x + 24, y + 4);
    }
  }

  drawMinimap(game, mx, my, size, now) {
    const { ctx } = this;
    const { maze } = game;
    const t = size / maze.size;
    ctx.fillStyle = '#0a1120';
    roundRect(ctx, mx - 5, my - 5, size + 10, size + 10, 10);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let y = 0; y < maze.size; y++) {
      for (let x = 0; x < maze.size; x++) {
        const i = maze.idx(x, y);
        if (!game.explored[i]) continue;
        ctx.fillStyle = maze.isFloor(x, y)
          ? game.visible[i] ? '#7d94c4' : '#42557c'
          : '#1b2947';
        ctx.fillRect(mx + x * t, my + y * t, Math.ceil(t), Math.ceil(t));
      }
    }
    const dot = (tile, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx + (tile.x + 0.5) * t, my + (tile.y + 0.5) * t, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const k of game.keyTiles) if (!k.taken && this.seen(game, k)) dot(k, P.key, Math.max(3, t * 0.42));
    if (this.seen(game, game.exit)) {
      dot(game.exit, game.gateOpen() ? P.teal : P.danger, Math.max(3.5, t * 0.5));
    }
    const blink = 0.75 + 0.25 * Math.sin(now / 240);
    ctx.globalAlpha = blink;
    dot(game.player, P.goldBright, Math.max(3.5, t * 0.48));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#0a1120';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mx + (game.player.x + 0.5) * t, my + (game.player.y + 0.5) * t, Math.max(3.5, t * 0.48), 0, Math.PI * 2);
    ctx.stroke();
  }

  button(id, label, cx, cy, w = 320) {
    const { ctx } = this;
    const h = 52;
    const x = cx - w / 2;
    const y = cy - h / 2;
    const hover = this.mouse && this.mouse.x >= x && this.mouse.x <= x + w && this.mouse.y >= y && this.mouse.y <= y + h;
    ctx.fillStyle = hover ? P.gold : 'rgba(19,31,56,0.92)';
    roundRect(ctx, x, y, w, h, 26);
    ctx.fill();
    ctx.strokeStyle = P.gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hover ? P.ink : P.paper;
    ctx.font = '700 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
    this.buttons.push({ id, x, y, w, h });
  }

  drawTitle(game, now) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,13,26,0.85)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    // Lantern emblem.
    const ly = 138 + Math.sin(now / 700) * 5;
    const glow = ctx.createRadialGradient(cx, ly, 4, cx, ly, 130);
    glow.addColorStop(0, 'rgba(255,220,140,0.9)');
    glow.addColorStop(0.4, 'rgba(255,170,80,0.35)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, ly, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = P.gold;
    ctx.lineWidth = 4;
    roundRect(ctx, cx - 26, ly - 38, 52, 76, 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 26, ly - 38);
    ctx.quadraticCurveTo(cx, ly - 74, cx + 26, ly - 38);
    ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath();
    ctx.ellipse(cx, ly + 4, 13, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = P.paper;
    ctx.font = '700 76px Georgia, serif';
    ctx.fillText('Lantern Labyrinth', cx, 292);
    ctx.fillStyle = P.goldBright;
    ctx.font = 'italic 23px Georgia, serif';
    ctx.fillText('Six dark mazes. One lantern. Every key, or no way out.', cx, 332);

    const cards = [
      ['Explore', 'Your lantern reveals the maze;\nthe map fills as you go.'],
      ['Gather', 'Find every golden key to\nunlock the teal EXIT gate.'],
      ['Endure', 'Oil burns down, shades steal\ntime — braziers relight you.'],
    ];
    cards.forEach((card, i) => {
      const cardX = cx - 480 + i * 330;
      ctx.fillStyle = 'rgba(19,31,56,0.9)';
      roundRect(ctx, cardX, 376, 300, 118, 16);
      ctx.fill();
      ctx.strokeStyle = P.panelEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = P.goldBright;
      ctx.font = '700 22px Georgia, serif';
      ctx.fillText(card[0], cardX + 150, 412);
      ctx.fillStyle = P.paper;
      ctx.font = '16px system-ui, sans-serif';
      card[1].split('\n').forEach((line, j) => ctx.fillText(line, cardX + 150, 442 + j * 23));
    });

    this.button('start', 'Light the lantern  (Enter)', cx, 566, 380);
    ctx.fillStyle = P.paperDim;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('WASD / arrows to walk · click to pathfind · Space for a compass pulse', cx, 632);
    if (game.best) {
      ctx.fillStyle = P.gold;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(`Best campaign: ${game.best.score} points in ${formatTime(game.best.timeMs)}`, cx, 664);
    }
  }

  drawOverlay(game, title, subtitle, buttons) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = P.paper;
    ctx.font = '700 58px Georgia, serif';
    ctx.fillText(title, cx, 300);
    ctx.fillStyle = P.paperDim;
    ctx.font = 'italic 21px Georgia, serif';
    ctx.fillText(subtitle, cx, 342);
    buttons.forEach((b, i) => this.button(b.id, b.label, cx, 430 + i * 74));
  }

  drawHelp(game) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,13,26,0.86)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = P.paper;
    ctx.font = '700 48px Georgia, serif';
    ctx.fillText('How to carry the light', cx, 120);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = P.paperDim;
    ctx.fillText('Find every key, reach the EXIT gate, and keep the lantern fed.', cx, 156);
    let y = 216;
    for (const [keys, what] of CONTROLS_TEXT) {
      ctx.textAlign = 'right';
      ctx.fillStyle = P.goldBright;
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillText(keys, cx - 24, y);
      ctx.textAlign = 'left';
      ctx.fillStyle = P.paper;
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(what, cx + 24, y);
      y += 38;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = P.paperDim;
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText('Stars are optional glory. Shades cost 8 seconds. Chalk never lies.', cx, y + 18);
    this.button('resume', 'Back to the dark  (H)', cx, y + 84);
  }

  drawLevelDone(game, now) {
    const r = game.lastResult;
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,13,26,0.85)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = P.teal;
    ctx.font = '700 60px Georgia, serif';
    ctx.fillText(`Level ${r.level} escaped`, cx, 216);
    // Lantern rating.
    for (let i = 0; i < 3; i++) {
      const lx = cx - 90 + i * 90;
      const lit = i < r.lanterns;
      if (lit) {
        const glow = ctx.createRadialGradient(lx, 292, 2, lx, 292, 62);
        glow.addColorStop(0, 'rgba(255,220,140,0.85)');
        glow.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, 292, 62, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = lit ? P.gold : '#3a4a6e';
      ctx.lineWidth = 3.5;
      roundRect(ctx, lx - 20, 262, 40, 60, 8);
      ctx.stroke();
      ctx.fillStyle = lit ? '#ffd97a' : '#26334f';
      ctx.beginPath();
      ctx.ellipse(lx, 294, 9, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = P.paper;
    ctx.font = '20px system-ui, sans-serif';
    const lines = [
      `Time ${formatTime(r.timeMs)}   ·   Steps ${r.steps}   ·   Stars ${r.stars}/${r.starsTotal}   ·   Map ${Math.round(r.explored * 100)}%`,
      `Level score ${r.score}   ·   Campaign total ${game.totalScore}`,
    ];
    lines.forEach((line, i) => ctx.fillText(line, cx, 392 + i * 34));
    this.button('next', `Into level ${r.level + 1}  (Enter)`, cx, 512, 360);
    ctx.fillStyle = P.paperDim;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('The next maze is larger, darker, and better haunted.', cx, 572);
  }

  drawVictory(game, now) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    // Fireflies of relief.
    for (let i = 0; i < 46; i++) {
      const x = hash2(i, 41) * VIEW.width;
      const y = (hash2(i, 43) * VIEW.height - now * 0.02 * (0.5 + hash2(i, 47))) % VIEW.height;
      ctx.fillStyle = `rgba(255,217,122,${0.25 + 0.5 * Math.abs(Math.sin(now / 500 + i))})`;
      ctx.beginPath();
      ctx.arc(x, (y + VIEW.height) % VIEW.height, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = P.goldBright;
    ctx.font = '700 68px Georgia, serif';
    ctx.fillText('You carried the light out', cx, 252);
    ctx.fillStyle = P.paper;
    ctx.font = 'italic 23px Georgia, serif';
    ctx.fillText('All six labyrinths, escaped. The dark keeps the rest.', cx, 298);
    ctx.font = '700 30px Georgia, serif';
    ctx.fillText(`Score ${game.totalScore}   ·   Time ${formatTime(game.totalTimeMs)}   ·   Steps ${game.totalSteps}`, cx, 378);
    if (game.best) {
      ctx.fillStyle = P.gold;
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillText(`Best campaign: ${game.best.score} points in ${formatTime(game.best.timeMs)}`, cx, 422);
    }
    this.button('again', 'Light it again  (Enter)', cx, 508, 360);
    this.button('endless', 'Keep descending (endless)', cx, 582, 360);
  }
}

function starPath(ctx, cx, cy, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function mix(hexA, hexB, f) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * f);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * f);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * f);
  return `rgb(${r},${g},${bl})`;
}
