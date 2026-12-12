// Boot and the frame loop: fixed-step simulation, one canvas scaled to the
// window, screens and buttons routed to the world, events routed to sound.
// A ?shot= scene (see shots.js) stages a deterministic frame instead of
// starting the loop, which is how the entry's screenshots are taken.

import { BEST_KEY, STAGE, STEP } from './config.js';
import { createSoundBank } from './audio.js';
import { createInput } from './input.js';
import { buttonsFor, cameraFor, drawGame, worldToScreen } from './render.js';
import { stageShot } from './shots.js';
import { MODE_CLEAR, MODE_OVER, MODE_PAUSE, MODE_PLAY, MODE_TITLE, MODE_WIN, createWorld } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const world = createWorld(Number.isFinite(seedParam) ? seedParam : 20261212);
const state = world.state;
const sound = createSoundBank();
const input = createInput(canvas, STAGE);

let best = 0;
try {
  best = Number.parseInt(window.localStorage.getItem(BEST_KEY) || '0', 10) || 0;
} catch {
  best = 0;
}

function saveBest() {
  if (state.score <= best) return;
  best = state.score;
  try {
    window.localStorage.setItem(BEST_KEY, String(best));
  } catch {
    // Private browsing: the run still counts, it just is not remembered.
  }
}

function announce(message) {
  if (status) status.textContent = message;
}

function playEvents(events) {
  for (const event of events) {
    const type = typeof event === 'string' ? event : event.type;
    if (type === 'shard') sound.shard(event.combo || 0);
    else if (type === 'key') { sound.key(); announce('Key found. The exit is open.'); }
    else if (type === 'locked') sound.locked();
    else if (type === 'flare') sound.flare();
    else if (type === 'flarePickup' || type === 'heart') sound.heart();
    else if (type === 'dash') sound.dash();
    else if (type === 'hurt') { sound.hurt(); announce(`Caught. ${state.hearts} hearts left.`); }
    else if (type === 'guardianNear') sound.guardianNear();
    else if (type === 'levelClear') { sound.levelClear(); saveBest(); announce(`Depth ${state.level} cleared. Score ${state.score}.`); }
    else if (type === 'gameOver') { sound.gameOver(); saveBest(); announce(`Game over. Score ${state.score}.`); }
    else if (type === 'tick') sound.tick();
    else if (type === 'step') sound.step();
  }
}

function startRun() {
  sound.unlock();
  world.resetRun();
  state.mode = MODE_PLAY;
  announce('Depth 1. Find the golden key.');
}

function nextDepth() {
  sound.unlock();
  world.startLevel(state.level + 1);
  state.mode = MODE_PLAY;
  announce(`Depth ${state.level}. Find the golden key.`);
}

function handleButton(id) {
  if (id === 'start' || id === 'restart') startRun();
  else if (id === 'next' || id === 'endless') {
    if (id === 'endless') state.endless = true;
    nextDepth();
  } else if (id === 'resume') state.mode = MODE_PLAY;
  else if (id === 'pause') state.mode = state.mode === MODE_PAUSE ? MODE_PLAY : MODE_PAUSE;
  else if (id === 'flare') playEvents(world.useFlare());
  else if (id === 'mute') sound.toggleMute();
}

function handleActions(actions) {
  for (const action of actions) {
    if (typeof action === 'object' && action.type === 'click') {
      sound.unlock();
      const button = buttonsFor(state, sound.muted).find(
        (b) => action.x >= b.x && action.x <= b.x + b.w && action.y >= b.y && action.y <= b.y + b.h,
      );
      if (button) handleButton(button.id);
      continue;
    }
    if (action === 'confirm') {
      if (state.mode === MODE_TITLE || state.mode === MODE_OVER) startRun();
      else if (state.mode === MODE_CLEAR || state.mode === MODE_WIN) handleButton(state.mode === MODE_WIN ? 'endless' : 'next');
      else if (state.mode === MODE_PAUSE) state.mode = MODE_PLAY;
      else if (state.mode === MODE_PLAY) playEvents(world.useFlare());
    } else if (action === 'flare') {
      sound.unlock();
      playEvents(world.useFlare());
    } else if (action === 'pause') {
      if (state.mode === MODE_PLAY) state.mode = MODE_PAUSE;
      else if (state.mode === MODE_PAUSE) state.mode = MODE_PLAY;
    } else if (action === 'mute') {
      sound.toggleMute();
    } else if (action === 'restart') {
      if (state.mode !== MODE_TITLE) startRun();
    }
  }
}

function resize() {
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  canvas.width = STAGE.width;
  canvas.height = STAGE.height;
  canvas.style.width = `${Math.floor(STAGE.width * scale)}px`;
  canvas.style.height = `${Math.floor(STAGE.height * scale)}px`;
}
window.addEventListener('resize', resize);
resize();

const shot = params.get('shot');
if (shot) {
  const staged = stageShot(shot, world);
  drawGame(ctx, state, { time: 2.4, best: staged.best, muted: false });
} else {
  let last = performance.now();
  let accumulator = 0;
  let clock = 0;
  const frame = (now) => {
    const frameSeconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += frameSeconds;
    handleActions(input.takeActions());
    accumulator += frameSeconds;
    while (accumulator >= STEP) {
      const camera = cameraFor(state);
      const playerScreen = worldToScreen(camera, state.player.pos);
      const direction = state.mode === MODE_PLAY ? input.direction(playerScreen) : { x: 0, y: 0 };
      playEvents(world.step(STEP, direction, input.dashHeld));
      accumulator -= STEP;
    }
    if (state.score > best) saveBest();
    drawGame(ctx, state, { time: clock, best, muted: sound.muted, joystick: input.joystick });
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}
