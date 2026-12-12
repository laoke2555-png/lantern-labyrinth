// Entry point: wires state, renderer, input and sound into the frame
// loop, and routes overlay buttons / hotkeys to game actions.

import { Game, PHASE } from './state.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { applyShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') || 'lantern';
const shot = params.get('shot');

const canvas = document.getElementById('game');
const game = new Game(seed);
const renderer = new Renderer(canvas);
const sound = new SoundBank();

if (shot) applyShot(game, shot);

function onAction(id) {
  sound.ensure();
  switch (id) {
    case 'start':
    case 'again':
      game.startRun();
      break;
    case 'confirm':
      if (game.phase === PHASE.TITLE || game.phase === PHASE.VICTORY) game.startRun();
      else if (game.phase === PHASE.LEVEL_DONE) game.nextLevel();
      break;
    case 'next':
      game.nextLevel();
      break;
    case 'endless':
      game.nextLevel();
      break;
    case 'restart':
      game.restartLevel();
      break;
    case 'pause':
      if (game.phase === PHASE.PLAYING) game.phase = PHASE.PAUSED;
      else if (game.phase === PHASE.PAUSED || game.phase === PHASE.HELP) game.phase = PHASE.PLAYING;
      break;
    case 'help':
      if (game.phase === PHASE.PLAYING || game.phase === PHASE.PAUSED) game.phase = PHASE.HELP;
      else if (game.phase === PHASE.HELP) game.phase = PHASE.PLAYING;
      break;
    case 'resume':
      if (game.phase === PHASE.PAUSED || game.phase === PHASE.HELP) game.phase = PHASE.PLAYING;
      break;
    case 'mute':
      game.muted = !game.muted;
      sound.setMuted(game.muted);
      game.say(game.muted ? 'Sound off.' : 'Sound on.');
      break;
    default:
      break;
  }
}

const input = new Input(canvas, game, renderer, {
  onAction,
  onFirstGesture: () => sound.ensure(),
});

let last = performance.now();
const FROZEN_NOW = 42000; // shot mode: one fixed, flattering instant

function frame(nowMs) {
  const now = shot ? FROZEN_NOW : nowMs;
  const dt = Math.min(50, Math.max(0, nowMs - last));
  last = nowMs;
  if (!shot) {
    input.poll();
    game.update(dt, nowMs);
    for (const event of game.events.splice(0)) sound.play(event.type);
  }
  renderer.draw(game, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
