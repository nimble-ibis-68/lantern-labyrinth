// Lantern Labyrinth tuning: every number that shapes a run lives here, so the
// maze, the guardians and the renderer can stay about their own jobs. The
// playfield is a fixed 1280x720 logical stage; the canvas scales to the window.

export const STAGE = { width: 1280, height: 720 };
export const STEP = 1 / 60;

/** The maze viewport (left) and the map-and-stats panel (right). */
export const VIEW = { x: 24, y: 92, width: 884, height: 604 };
export const PANEL = { x: 932, y: 24, width: 324, height: 672 };
export const HUD = { x: 24, y: 18, width: 884, height: 62 };

/**
 * Five hand-tuned depths, then the labyrinth keeps growing past the last row.
 * Each depth is bigger, darker, better stocked and worse guarded than the last:
 * the reason a run gets harder is written in this table, not hidden in code.
 */
export const LEVELS = [
  { name: 'Ember Gate', cols: 13, rows: 9, guardians: 1, guardianSpeed: 1.85, shards: 7, flares: 2, seconds: 105, light: 4.6, braid: 0.24 },
  { name: 'Moss Hollow', cols: 17, rows: 11, guardians: 1, guardianSpeed: 2.0, shards: 10, flares: 2, seconds: 135, light: 4.3, braid: 0.22 },
  { name: 'Crystal Throat', cols: 21, rows: 13, guardians: 2, guardianSpeed: 2.15, shards: 13, flares: 3, seconds: 165, light: 4.0, braid: 0.20 },
  { name: 'The Drowned Stair', cols: 25, rows: 15, guardians: 2, guardianSpeed: 2.3, shards: 16, flares: 3, seconds: 195, light: 3.7, braid: 0.18 },
  { name: 'Heart of the Labyrinth', cols: 29, rows: 17, guardians: 3, guardianSpeed: 2.45, shards: 19, flares: 4, seconds: 225, light: 3.5, braid: 0.16 },
];

/** How far (in corridor steps) a guardian can scent the lantern and hunt. */
export const GUARDIAN_SCENT = 9;

export function levelSpec(level) {
  const base = LEVELS[Math.min(level, LEVELS.length) - 1];
  if (level <= LEVELS.length) return { ...base, level };
  const extra = level - LEVELS.length;
  return {
    ...base,
    level,
    name: `Heart of the Labyrinth +${extra}`,
    cols: base.cols + extra * 2,
    rows: base.rows + extra * 2,
    guardians: base.guardians + Math.floor(extra / 2),
    guardianSpeed: base.guardianSpeed + extra * 0.08,
    shards: base.shards + extra * 2,
    seconds: base.seconds + extra * 25,
    light: Math.max(3.1, base.light - extra * 0.1),
  };
}

export const PLAYER = {
  radius: 0.30,          // in maze cells
  speed: 4.8,            // cells per second
  dashSpeed: 7.9,
  dashSeconds: 0.42,
  dashCooldown: 1.15,
  invulnerable: 2.2,     // seconds of grace after a guardian catches you
  hearts: 3,
};

export const SCORE = {
  shard: 100,
  key: 250,
  heart: 150,
  flarePickup: 50,
  levelClear: 500,
  perSecondLeft: 5,
  guardianStunned: 75,
  hitPenaltySeconds: 10,
};

export const FLARE = { radius: 6.5, stunSeconds: 3.2, revealSeconds: 4.5 };

export const PALETTE = {
  night: '#0b1026',
  deep: '#111936',
  panel: '#16204a',
  panelEdge: '#33458f',
  floorA: '#1d2a5e',
  floorB: '#18234e',
  exploredFloor: '#24336e',
  wall: '#3f5fc4',
  wallTop: '#7ea2ff',
  wallShade: '#22336e',
  hedge: '#2e7d6b',
  gold: '#ffd166',
  goldDeep: '#e09f3e',
  shard: '#6ff3ff',
  key: '#ffe08a',
  exit: '#7dffb0',
  guardian: '#b388ff',
  guardianDeep: '#5e35b1',
  cloak: '#ff8a5c',
  cloakDeep: '#d95d39',
  skin: '#ffe0bd',
  text: '#f4f6ff',
  muted: '#a9b6e8',
  danger: '#ff5d73',
  heart: '#ff6b8a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const BEST_KEY = 'lantern-labyrinth.best';
