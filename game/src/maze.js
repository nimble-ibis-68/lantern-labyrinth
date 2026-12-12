// The labyrinth itself: carving, braiding, and the breadth-first searches that
// place the key, the exit and the guardians, and that walk the guardians
// toward the player. A cell keeps four walls (north, east, south, west);
// neighbours share a wall, so opening one side opens the other.

import { randInt, shuffled } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's', name: 'north' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w', name: 'east' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n', name: 'south' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e', name: 'west' },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Open neighbours of a cell, as {x, y, dir} records. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    if (cell[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

function knockThrough(maze, x, y, dir) {
  maze.cells[cellIndex(maze, x, y)][dir.wall] = false;
  maze.cells[cellIndex(maze, x + dir.dx, y + dir.dy)][dir.opposite] = false;
}

/**
 * Carve a perfect maze with an iterative depth-first walk (long winding
 * corridors, satisfying dead ends), then braid it: knock through a few extra
 * walls so a chased player sometimes finds a loop to escape through instead
 * of a guaranteed trap. Dead ends that survive are where the treasure sits.
 */
export function generateMaze(cols, rows, random, braid = 0.08) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, n: true, e: true, s: true, w: true, seen: false });
    }
  }
  const maze = { cols, rows, cells };
  const stack = [{ x: 0, y: 0 }];
  cells[0].seen = true;
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = here.x + dir.dx;
      const ny = here.y + dir.dy;
      return inBounds(maze, nx, ny) && !cells[cellIndex(maze, nx, ny)].seen;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[randInt(random, options.length)];
    knockThrough(maze, here.x, here.y, dir);
    const next = { x: here.x + dir.dx, y: here.y + dir.dy };
    cells[cellIndex(maze, next.x, next.y)].seen = true;
    stack.push(next);
  }
  for (const cell of cells) cell.seen = false;

  // Braiding: prefer walls at dead ends, because turning a dead end into a
  // loop changes a route; a random wall in a corridor rarely does.
  const deadEnds = shuffled(random, cells.filter((c) => openNeighbours(maze, c.x, c.y).length === 1));
  const braidCount = Math.floor(deadEnds.length * braid * 2);
  let braided = 0;
  for (const cell of deadEnds) {
    if (braided >= braidCount) break;
    const closed = DIRS.filter((dir) => cell[dir.wall] && inBounds(maze, cell.x + dir.dx, cell.y + dir.dy));
    if (closed.length === 0) continue;
    knockThrough(maze, cell.x, cell.y, closed[randInt(random, closed.length)]);
    braided += 1;
  }
  return maze;
}

/**
 * Breadth-first distances from one cell to everywhere, plus the parent each
 * cell was reached from. Guardians, placement and the screenshot autopilot
 * all read this one search instead of rolling their own.
 */
export function flood(maze, startX, startY) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const parent = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [cellIndex(maze, startX, startY)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const here = queue[head];
    const x = here % maze.cols;
    const y = Math.floor(here / maze.cols);
    for (const next of openNeighbours(maze, x, y)) {
      const ni = cellIndex(maze, next.x, next.y);
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[here] + 1;
      parent[ni] = here;
      queue.push(ni);
    }
  }
  return { dist, parent };
}

/** The shortest cell-by-cell route between two cells, start excluded. */
export function findPath(maze, fromX, fromY, toX, toY) {
  if (fromX === toX && fromY === toY) return [];
  const { dist, parent } = flood(maze, toX, toY);
  if (dist[cellIndex(maze, fromX, fromY)] < 0) return [];
  const path = [];
  let here = cellIndex(maze, fromX, fromY);
  while (parent[here] !== -1) {
    here = parent[here];
    path.push({ x: here % maze.cols, y: Math.floor(here / maze.cols) });
  }
  return path;
}

/** Cells ranked by walking distance from a point, farthest first. */
export function cellsByDistance(maze, fromX, fromY) {
  const { dist } = flood(maze, fromX, fromY);
  return maze.cells
    .map((cell) => ({ x: cell.x, y: cell.y, dist: dist[cellIndex(maze, cell.x, cell.y)] }))
    .filter((c) => c.dist >= 0)
    .sort((a, b) => b.dist - a.dist);
}

/** Dead ends (one way in), the natural hiding places for keys and shards. */
export function deadEnds(maze) {
  return maze.cells.filter((c) => openNeighbours(maze, c.x, c.y).length === 1);
}
