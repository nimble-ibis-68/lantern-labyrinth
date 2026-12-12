// The run itself: one keeper, one lantern, a key, a locked way out, and the
// guardians who know the corridors better than you do. This module owns the
// state and the rules and draws nothing; the renderer only reads it.
//
// The loop of a depth: find the golden key (always hidden off the direct
// route), gather moon shards from the dead ends if you dare, spend flares to
// stun a guardian and light the map, and reach the green exit before the
// lantern burns down. Being caught costs a heart and ten seconds.

import { FLARE, GUARDIAN_SCENT, PLAYER, SCORE, levelSpec } from './config.js';
import { cellIndex, cellsByDistance, deadEnds, findPath, flood, generateMaze } from './maze.js';
import { createRandom, randInt, shuffled } from './random.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSE = 'pause';
export const MODE_CLEAR = 'clear';
export const MODE_OVER = 'over';
export const MODE_WIN = 'win';

const centre = (cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 });
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function placePickups(maze, random, spec, start, exit, keyCell) {
  const taken = new Set([cellIndex(maze, start.x, start.y), cellIndex(maze, exit.x, exit.y), cellIndex(maze, keyCell.x, keyCell.y)]);
  const { dist } = flood(maze, start.x, start.y);
  const dead = shuffled(random, deadEnds(maze)).filter((c) => !taken.has(cellIndex(maze, c.x, c.y)));
  const anywhere = shuffled(random, maze.cells).filter(
    (c) => !taken.has(cellIndex(maze, c.x, c.y)) && dist[cellIndex(maze, c.x, c.y)] >= 4,
  );
  const pick = (pool, count, kind, out) => {
    for (const cell of pool) {
      if (count <= 0) break;
      const id = cellIndex(maze, cell.x, cell.y);
      if (taken.has(id)) continue;
      taken.add(id);
      out.push({ kind, cell: { x: cell.x, y: cell.y }, pos: centre(cell), taken: false, phase: random() * Math.PI * 2 });
      count -= 1;
    }
  };
  const pickups = [];
  // Shards reward the dead ends first: a wrong turn pays, if you survive it.
  pick(dead, Math.ceil(spec.shards * 0.65), 'shard', pickups);
  pick(anywhere, spec.shards - pickups.length, 'shard', pickups);
  pick(anywhere, 2, 'flare', pickups);
  if (spec.level >= 2) pick(dead, 1, 'heart', pickups);
  return pickups;
}

function spawnGuardians(maze, random, spec, start) {
  const far = cellsByDistance(maze, start.x, start.y).filter((c) => c.dist >= Math.floor((spec.cols + spec.rows) * 0.55));
  const pool = shuffled(random, far.slice(0, Math.max(12, far.length >> 1)));
  const guardians = [];
  for (const cell of pool) {
    if (guardians.length >= spec.guardians) break;
    if (guardians.some((g) => Math.abs(g.cell.x - cell.x) + Math.abs(g.cell.y - cell.y) < 6)) continue;
    guardians.push({
      pos: centre(cell),
      cell: { x: cell.x, y: cell.y },
      path: [],
      repath: random() * 0.4,
      stunned: 0,
      hunting: false,
      patrolTarget: null,
      phase: random() * Math.PI * 2,
      speed: spec.guardianSpeed * (0.92 + random() * 0.16),
    });
  }
  return guardians;
}

/** Push a circle out of every nearby wall segment; returns true if it touched. */
function collideWithWalls(maze, pos, radius) {
  let touched = false;
  const minX = Math.max(0, Math.floor(pos.x - 1));
  const maxX = Math.min(maze.cols - 1, Math.floor(pos.x + 1));
  const minY = Math.max(0, Math.floor(pos.y - 1));
  const maxY = Math.min(maze.rows - 1, Math.floor(pos.y + 1));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const cell = maze.cells[cellIndex(maze, x, y)];
      const segments = [];
      if (cell.n) segments.push([x, y, x + 1, y]);
      if (cell.s) segments.push([x, y + 1, x + 1, y + 1]);
      if (cell.w) segments.push([x, y, x, y + 1]);
      if (cell.e) segments.push([x + 1, y, x + 1, y + 1]);
      for (const [x1, y1, x2, y2] of segments) {
        const vx = x2 - x1;
        const vy = y2 - y1;
        const t = Math.max(0, Math.min(1, ((pos.x - x1) * vx + (pos.y - y1) * vy) / (vx * vx + vy * vy)));
        const px = x1 + vx * t;
        const py = y1 + vy * t;
        const dx = pos.x - px;
        const dy = pos.y - py;
        const d = Math.hypot(dx, dy);
        if (d > 0.0001 && d < radius) {
          pos.x = px + (dx / d) * radius;
          pos.y = py + (dy / d) * radius;
          touched = true;
        } else if (d <= 0.0001) {
          pos.y += radius;
          touched = true;
        }
      }
    }
  }
  pos.x = Math.max(radius, Math.min(maze.cols - radius, pos.x));
  pos.y = Math.max(radius, Math.min(maze.rows - radius, pos.y));
  return touched;
}

export function createWorld(baseSeed = 20261212) {
  const state = {
    mode: MODE_TITLE,
    baseSeed,
    level: 1,
    spec: levelSpec(1),
    maze: null,
    start: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
    keyCell: { x: 0, y: 0 },
    pickups: [],
    guardians: [],
    explored: new Uint8Array(0),
    exploredCount: 0,
    player: { pos: { x: 0.5, y: 0.5 }, cell: { x: 0, y: 0 }, facing: { x: 1, y: 0 }, moving: false, walkPhase: 0 },
    score: 0,
    hearts: PLAYER.hearts,
    hasKey: false,
    shardsGot: 0,
    shardsTotal: 0,
    flares: 0,
    steps: 0,
    totalSteps: 0,
    elapsed: 0,
    totalElapsed: 0,
    timeLeft: 0,
    invulnerable: 0,
    dashTimer: 0,
    dashCooldown: 0,
    revealTimer: 0,
    combo: 0,
    comboTimer: 0,
    message: '',
    messageTimer: 0,
    shake: 0,
    flash: 0,
    particles: [],
    floaters: [],
    lastClear: null,
    deaths: 0,
    rng: createRandom(baseSeed),
  };

  function say(text, seconds = 2.6) {
    state.message = text;
    state.messageTimer = seconds;
  }

  function burst(pos, colour, count = 14, speed = 2.2) {
    for (let i = 0; i < count; i += 1) {
      const angle = state.rng() * Math.PI * 2;
      const v = speed * (0.35 + state.rng() * 0.85);
      state.particles.push({
        x: pos.x, y: pos.y,
        vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.6,
        life: 0.55 + state.rng() * 0.5, maxLife: 1, colour,
        size: 0.035 + state.rng() * 0.05,
      });
    }
  }

  function floatText(pos, text, colour) {
    state.floaters.push({ x: pos.x, y: pos.y - 0.45, text, colour, life: 1.15 });
  }

  function markExplored() {
    const { maze, player } = state;
    // Only what the lantern itself has lit is remembered. A flare shows the
    // whole map for a few seconds (the renderer reads revealTimer), but it
    // does not fill the map in for you — walking does that.
    const radius = 2.7;
    const cx = Math.floor(player.pos.x);
    const cy = Math.floor(player.pos.y);
    const reach = Math.ceil(radius);
    for (let y = Math.max(0, cy - reach); y <= Math.min(maze.rows - 1, cy + reach); y += 1) {
      for (let x = Math.max(0, cx - reach); x <= Math.min(maze.cols - 1, cx + reach); x += 1) {
        if (Math.hypot(x + 0.5 - player.pos.x, y + 0.5 - player.pos.y) > radius) continue;
        const id = cellIndex(maze, x, y);
        if (!state.explored[id]) {
          state.explored[id] = 1;
          state.exploredCount += 1;
        }
      }
    }
  }

  function startLevel(level) {
    const spec = levelSpec(level);
    const random = createRandom(state.baseSeed + level * 7919);
    const maze = generateMaze(spec.cols, spec.rows, random, spec.braid);
    const start = { x: 0, y: spec.rows - 1 };
    const ranked = cellsByDistance(maze, start.x, start.y);
    const exit = { x: ranked[0].x, y: ranked[0].y };
    // The key hides in a far dead end that is not on the exit's doorstep, so
    // the direct route to the way out is never the whole level.
    const { dist: fromStart } = flood(maze, start.x, start.y);
    const { dist: fromExit } = flood(maze, exit.x, exit.y);
    const farthest = ranked[0].dist;
    const keyCandidates = deadEnds(maze)
      .filter((c) => !(c.x === exit.x && c.y === exit.y) && !(c.x === start.x && c.y === start.y))
      .map((c) => ({
        x: c.x, y: c.y,
        // About three-fifths of the way out, and well away from the exit
        // itself: a detour worth taking, not a second whole maze.
        score: -Math.abs(fromStart[cellIndex(maze, c.x, c.y)] - farthest * 0.62)
          + Math.min(16, fromExit[cellIndex(maze, c.x, c.y)]) * 0.7,
      }))
      .sort((a, b) => b.score - a.score);
    const keyPick = keyCandidates[randInt(random, Math.min(4, keyCandidates.length))] || ranked[Math.floor(ranked.length / 2)];

    state.level = level;
    state.spec = spec;
    state.maze = maze;
    state.start = start;
    state.exit = exit;
    state.keyCell = { x: keyPick.x, y: keyPick.y };
    state.pickups = placePickups(maze, random, spec, start, exit, state.keyCell);
    state.guardians = spawnGuardians(maze, random, spec, start);
    state.explored = new Uint8Array(spec.cols * spec.rows);
    state.exploredCount = 0;
    state.player.pos = centre(start);
    state.player.cell = { ...start };
    state.player.facing = { x: 1, y: 0 };
    state.hasKey = false;
    state.shardsGot = 0;
    state.shardsTotal = state.pickups.filter((p) => p.kind === 'shard').length;
    state.flares = spec.flares;
    state.steps = 0;
    state.elapsed = 0;
    state.timeLeft = spec.seconds;
    state.invulnerable = 1.2;
    state.dashTimer = 0;
    state.dashCooldown = 0;
    state.revealTimer = 0;
    state.combo = 0;
    state.particles = [];
    state.floaters = [];
    state.rng = createRandom(state.baseSeed * 31 + level * 104729);
    markExplored();
    say(level === 1 ? 'Find the golden key, then reach the green exit' : `${spec.name} — find the key`, 3.4);
  }

  function resetRun() {
    state.score = 0;
    state.hearts = PLAYER.hearts;
    state.totalSteps = 0;
    state.totalElapsed = 0;
    state.deaths = 0;
    state.lastClear = null;
    startLevel(1);
  }

  function loseHeart(reason, events) {
    state.hearts -= 1;
    state.deaths += 1;
    state.shake = 0.55;
    state.flash = 0.5;
    burst(state.player.pos, '#ff5d73', 22, 3);
    events.push('hurt');
    if (state.hearts <= 0) {
      state.mode = MODE_OVER;
      events.push('gameOver');
      return;
    }
    state.player.pos = centre(state.start);
    state.player.cell = { ...state.start };
    state.invulnerable = PLAYER.invulnerable;
    state.timeLeft = Math.max(40, state.timeLeft - SCORE.hitPenaltySeconds);
    say(reason, 3);
    markExplored();
  }

  function completeLevel(events) {
    const timeBonus = Math.floor(state.timeLeft) * SCORE.perSecondLeft;
    state.score += SCORE.levelClear + timeBonus;
    state.lastClear = {
      level: state.level,
      name: state.spec.name,
      seconds: state.elapsed,
      steps: state.steps,
      shards: state.shardsGot,
      shardsTotal: state.shardsTotal,
      exploredPct: Math.round((state.exploredCount / (state.spec.cols * state.spec.rows)) * 100),
      timeBonus,
      clearBonus: SCORE.levelClear,
    };
    burst(centre(state.exit), '#7dffb0', 42, 3.4);
    burst(centre(state.exit), '#ffd166', 26, 2.4);
    if (state.hearts < PLAYER.hearts) state.hearts += 1;
    state.mode = state.level >= 5 && !state.endless ? MODE_WIN : MODE_CLEAR;
    events.push('levelClear');
  }

  function collect(pickup, events) {
    pickup.taken = true;
    if (pickup.kind === 'shard') {
      state.shardsGot += 1;
      state.combo = state.comboTimer > 0 ? state.combo + 1 : 0;
      state.comboTimer = 4;
      const gained = SCORE.shard + state.combo * 25;
      state.score += gained;
      burst(pickup.pos, '#6ff3ff', 13, 1.9);
      floatText(pickup.pos, `+${gained}`, '#6ff3ff');
      events.push({ type: 'shard', combo: state.combo });
    } else if (pickup.kind === 'flare') {
      state.flares += 1;
      state.score += SCORE.flarePickup;
      burst(pickup.pos, '#ffb35c', 13, 1.9);
      floatText(pickup.pos, '+1 flare', '#ffb35c');
      events.push('flarePickup');
    } else if (pickup.kind === 'heart') {
      state.hearts = Math.min(PLAYER.hearts, state.hearts + 1);
      state.score += SCORE.heart;
      burst(pickup.pos, '#ff6b8a', 16, 2);
      floatText(pickup.pos, '+1 heart', '#ff6b8a');
      events.push('heart');
    }
  }

  function useFlare(events = []) {
    if (state.mode !== MODE_PLAY || state.flares <= 0) return events;
    state.flares -= 1;
    state.revealTimer = FLARE.revealSeconds;
    burst(state.player.pos, '#ffb35c', 34, 4.2);
    let stunned = 0;
    for (const guardian of state.guardians) {
      if (Math.hypot(guardian.pos.x - state.player.pos.x, guardian.pos.y - state.player.pos.y) <= FLARE.radius) {
        guardian.stunned = FLARE.stunSeconds;
        guardian.hunting = false;
        guardian.patrolTarget = null;
        guardian.path = [];
        stunned += 1;
        burst(guardian.pos, '#ffd166', 12, 2);
      }
    }
    if (stunned > 0) {
      state.score += SCORE.guardianStunned * stunned;
      floatText(state.player.pos, `Guardian stunned +${SCORE.guardianStunned * stunned}`, '#ffd166');
    } else {
      floatText(state.player.pos, 'Flare lit — map revealed', '#ffb35c');
    }
    markExplored();
    events.push('flare');
    return events;
  }

  let lockedCooldown = 0;
  let nearCooldown = 0;
  let lastWholeSecond = -1;

  function step(dt, direction, dashHeld = false) {
    const events = [];
    // Particles and floaters live on every screen, so a clear or a death
    // still settles beautifully behind its panel.
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy = p.vy * 0.92 - 0.35 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floaters) {
      f.y -= dt * 0.55;
      f.life -= dt;
    }
    state.floaters = state.floaters.filter((f) => f.life > 0);
    state.shake = Math.max(0, state.shake - dt * 1.6);
    state.flash = Math.max(0, state.flash - dt * 1.4);
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (state.mode !== MODE_PLAY) return events;

    state.elapsed += dt;
    state.totalElapsed += dt;
    state.timeLeft -= dt;
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    state.revealTimer = Math.max(0, state.revealTimer - dt);
    state.comboTimer = Math.max(0, state.comboTimer - dt);
    lockedCooldown = Math.max(0, lockedCooldown - dt);
    nearCooldown = Math.max(0, nearCooldown - dt);

    const whole = Math.ceil(state.timeLeft);
    if (whole !== lastWholeSecond) {
      lastWholeSecond = whole;
      if (whole <= 10 && whole > 0) events.push('tick');
    }
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      loseHeart('The lantern burned down — back to the entrance', events);
      if (state.mode === MODE_PLAY) state.timeLeft = Math.max(45, state.spec.seconds * 0.35);
      return events;
    }

    // --- the keeper -------------------------------------------------------
    const player = state.player;
    const moving = Math.hypot(direction.x, direction.y) > 0.01;
    player.moving = moving;
    if (moving) {
      player.facing = { x: direction.x, y: direction.y };
      player.walkPhase += dt * (state.dashTimer > 0 ? 15 : 10);
      if (dashHeld && state.dashCooldown <= 0 && state.dashTimer <= 0) {
        state.dashTimer = PLAYER.dashSeconds;
        state.dashCooldown = PLAYER.dashCooldown;
        events.push('dash');
      }
    }
    state.dashTimer = Math.max(0, state.dashTimer - dt);
    const speed = state.dashTimer > 0 ? PLAYER.dashSpeed : PLAYER.speed;
    if (moving) {
      player.pos.x += direction.x * speed * dt;
      player.pos.y += direction.y * speed * dt;
      collideWithWalls(state.maze, player.pos, PLAYER.radius);
      if (state.dashTimer > 0 && state.rng() < 0.75) {
        state.particles.push({
          x: player.pos.x, y: player.pos.y + 0.15, vx: -direction.x * 0.7, vy: -direction.y * 0.7,
          life: 0.32, maxLife: 0.32, colour: '#ffb35c', size: 0.07,
        });
      }
    }
    const cellNow = { x: Math.floor(player.pos.x), y: Math.floor(player.pos.y) };
    if (cellNow.x !== player.cell.x || cellNow.y !== player.cell.y) {
      player.cell = cellNow;
      state.steps += 1;
      state.totalSteps += 1;
      if (state.steps % 2 === 0) events.push('step');
    }
    markExplored();

    // --- treasure ---------------------------------------------------------
    for (const pickup of state.pickups) {
      if (!pickup.taken && dist2(player.pos, pickup.pos) < 0.34) collect(pickup, events);
    }
    if (!state.hasKey && dist2(player.pos, centre(state.keyCell)) < 0.36) {
      state.hasKey = true;
      state.score += SCORE.key;
      burst(centre(state.keyCell), '#ffe08a', 26, 2.6);
      floatText(centre(state.keyCell), `Key found +${SCORE.key}`, '#ffe08a');
      say('Key found — the green exit is open', 3.2);
      events.push('key');
    }

    // --- the way out ------------------------------------------------------
    if (player.cell.x === state.exit.x && player.cell.y === state.exit.y) {
      if (state.hasKey) {
        completeLevel(events);
        return events;
      }
      if (lockedCooldown <= 0) {
        lockedCooldown = 2.4;
        say('Locked. The golden key is hidden in a dead end', 2.6);
        floatText(centre(state.exit), 'LOCKED', '#ff5d73');
        events.push('locked');
      }
    }

    // --- the guardians ----------------------------------------------------
    for (const guardian of state.guardians) {
      guardian.phase += dt * 3;
      if (guardian.stunned > 0) {
        guardian.stunned -= dt;
        continue;
      }
      guardian.repath -= dt;
      const gCell = { x: Math.floor(guardian.pos.x), y: Math.floor(guardian.pos.y) };
      guardian.cell = gCell;
      if (guardian.repath <= 0 || guardian.path.length === 0) {
        guardian.repath = 0.38;
        // A guardian hunts only what it can scent: within GUARDIAN_SCENT
        // corridor steps of the lantern it knows the way to you exactly.
        // Beyond that it patrols between dead ends, so breaking away and
        // going quiet genuinely loses it — and a flare breaks the scent.
        const toPlayer = findPath(state.maze, gCell.x, gCell.y, player.cell.x, player.cell.y);
        if (toPlayer.length <= GUARDIAN_SCENT) {
          guardian.hunting = true;
          guardian.path = toPlayer;
        } else {
          guardian.hunting = false;
          const arrived = !guardian.patrolTarget
            || (guardian.patrolTarget.x === gCell.x && guardian.patrolTarget.y === gCell.y);
          if (arrived || guardian.path.length === 0) {
            const haunts = deadEnds(state.maze);
            const haunt = haunts[randInt(state.rng, haunts.length)];
            guardian.patrolTarget = { x: haunt.x, y: haunt.y };
          }
          guardian.path = findPath(state.maze, gCell.x, gCell.y, guardian.patrolTarget.x, guardian.patrolTarget.y);
        }
      }
      const target = guardian.path.length > 0 ? centre(guardian.path[0]) : player.pos;
      const dx = target.x - guardian.pos.x;
      const dy = target.y - guardian.pos.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.09 && guardian.path.length > 0) guardian.path.shift();
      else if (len > 0.001) {
        // Guardians slow a touch when far away and press when they can see
        // your light: pressure, not a metronome.
        const range = Math.hypot(player.pos.x - guardian.pos.x, player.pos.y - guardian.pos.y);
        const pace = guardian.speed * (guardian.hunting ? (range < 4 ? 1.12 : 1) : 0.78);
        guardian.pos.x += (dx / len) * pace * dt;
        guardian.pos.y += (dy / len) * pace * dt;
      }
      const range = Math.hypot(player.pos.x - guardian.pos.x, player.pos.y - guardian.pos.y);
      if (range < 3.2 && nearCooldown <= 0 && state.invulnerable <= 0) {
        nearCooldown = 2.8;
        events.push('guardianNear');
      }
      if (range < 0.5 && state.invulnerable <= 0) {
        loseHeart('A guardian caught you — back to the entrance', events);
        return events;
      }
    }
    return events;
  }

  resetRun();
  return { state, startLevel, resetRun, step, useFlare, say, markExplored };
}
