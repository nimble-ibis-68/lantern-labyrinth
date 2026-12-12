// Screenshot scenes behind ?shot=cover|flare|title|clear. Each one plays the
// real rules forward with a pathfinding autopilot — walk to the key, then to
// the exit, flare when a guardian closes in — so every frame is a moment a
// player could actually reach, and the same seed always gives the same frame.

import { STEP } from './config.js';
import { findPath } from './maze.js';
import { MODE_CLEAR, MODE_PLAY, MODE_TITLE } from './world.js';

/** Steer toward the next cell on the shortest route to a target cell. */
function steerTo(state, target) {
  const player = state.player;
  const path = findPath(state.maze, player.cell.x, player.cell.y, target.x, target.y);
  const waypoint = path.length > 0
    ? { x: path[0].x + 0.5, y: path[0].y + 0.5 }
    : { x: target.x + 0.5, y: target.y + 0.5 };
  const dx = waypoint.x - player.pos.x;
  const dy = waypoint.y - player.pos.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function nearestGuardianRange(state) {
  let best = Infinity;
  for (const guardian of state.guardians) {
    best = Math.min(best, Math.hypot(guardian.pos.x - state.player.pos.x, guardian.pos.y - state.player.pos.y));
  }
  return best;
}

/**
 * Play forward until `done(state)` or the step budget runs out. The pilot
 * dashes on straights and spends a flare rather than be caught, exactly the
 * tools a player has; nothing is teleported or faked.
 */
function playUntil(world, done, maxSeconds, { flareWhenClose = false, shardsFirst = 0 } = {}) {
  const state = world.state;
  const maxSteps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < maxSteps; i += 1) {
    if (done(state)) break;
    if (state.mode !== MODE_PLAY) break;
    if (flareWhenClose && state.flares > 0 && nearestGuardianRange(state) < 2.6) {
      world.useFlare();
    }
    let target = state.hasKey ? state.exit : state.keyCell;
    if (state.shardsGot < shardsFirst) {
      // Detour into the dead ends first, as a shard-hunting player would.
      let nearest = null;
      let nearestPath = Infinity;
      for (const pickup of state.pickups) {
        if (pickup.taken || pickup.kind !== 'shard') continue;
        const path = findPath(state.maze, state.player.cell.x, state.player.cell.y, pickup.cell.x, pickup.cell.y);
        if (path.length < nearestPath) {
          nearestPath = path.length;
          nearest = pickup.cell;
        }
      }
      if (nearest) target = nearest;
    }
    world.step(STEP, steerTo(state, target), true);
  }
}

function settle(world, seconds) {
  for (let i = 0; i < seconds / STEP; i += 1) world.step(STEP, { x: 0, y: 0 }, false);
}

/**
 * Set `world` to the named scene and return the best score to show.
 * cover: depth 1, key in hand, guardian closing, most of the map filled —
 *        the whole maze, the exit and the run's numbers in one glance.
 * flare: a deeper, darker maze at the moment a flare stuns a guardian.
 * title: the title over a half-explored depth 2.
 * clear: the depth-cleared panel with a real run's counted stats.
 */
export function stageShot(name, world) {
  const state = world.state;
  world.resetRun();

  if (name === 'cover') {
    state.mode = MODE_PLAY;
    playUntil(world, (s) => s.hasKey, 90, { shardsFirst: 3 });
    // Head for the exit and stop while the chase is still on screen.
    playUntil(world, (s) => {
      const toExit = Math.hypot(s.exit.x + 0.5 - s.player.pos.x, s.exit.y + 0.5 - s.player.pos.y);
      return toExit < 3.4 || nearestGuardianRange(s) < 2.2;
    }, 60, { flareWhenClose: true });
    settle(world, 2.35);
    return { best: state.score };
  }

  if (name === 'flare') {
    world.startLevel(4);
    state.mode = MODE_PLAY;
    state.score = 1450;
    playUntil(world, (s) => nearestGuardianRange(s) < 3.1 && s.steps > 26, 120, { shardsFirst: 3 });
    world.useFlare();
    settle(world, 0.35);
    return { best: state.score };
  }

  if (name === 'clear') {
    world.startLevel(3);
    state.mode = MODE_PLAY;
    state.score = 900;
    playUntil(world, (s) => s.mode === MODE_CLEAR, 240, { flareWhenClose: true, shardsFirst: 5 });
    settle(world, 0.6);
    return { best: state.score };
  }

  // title (and anything unknown)
  world.startLevel(2);
  state.mode = MODE_PLAY;
  playUntil(world, (s) => s.steps >= 22, 60, { shardsFirst: 2 });
  state.mode = MODE_TITLE;
  settle(world, 0.2);
  return { best: 0 };
}
