// A tiny seeded random source (a splitmix-style hash feeding a mulberry core).
// The same seed always carves the same labyrinth, which is what makes the
// screenshot scenes reproducible and a shared seed a fair race.

export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  // Warm the state up so nearby seeds (level 1, 2, 3...) diverge at once.
  for (let i = 0; i < 4; i += 1) {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    state = (z ^ (z >>> 16)) >>> 0;
  }
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, bound). */
export function randInt(random, bound) {
  return Math.floor(random() * bound);
}

/** A shuffled copy; the input order is left alone. */
export function shuffled(random, items) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randInt(random, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * A stable 0..1 hash of a cell coordinate. Decoration (moss, pebbles, runes)
 * is derived from this instead of stored, so a cell always looks like itself
 * however often the camera passes over it.
 */
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + 0x27d4, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
