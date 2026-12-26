// Pure game rules: no DOM, no ads. Tested in test/game.test.js.
export const SIZE = 8;

const shape = (family, color, rows) => ({
  family, color,
  cells: rows.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === '#' ? [[r, c]] : [])))
});

export const SHAPES = [
  shape('dot', 'navy', ['#']),
  shape('line2', 'teal', ['##']), shape('line2', 'teal', ['#', '#']),
  shape('line3', 'slate', ['###']), shape('line3', 'slate', ['#', '#', '#']),
  shape('line4', 'crimson', ['####']), shape('line4', 'crimson', ['#', '#', '#', '#']),
  shape('square', 'amber', ['##', '##']),
  shape('L', 'navy', ['#.', '#.', '##']), shape('L', 'navy', ['###', '#..']),
  shape('L', 'navy', ['##', '.#', '.#']), shape('L', 'navy', ['..#', '###']),
  shape('T', 'plum', ['###', '.#.']), shape('T', 'plum', ['.#', '##', '.#']),
  shape('T', 'plum', ['.#.', '###']), shape('T', 'plum', ['#.', '##', '#.']),
  shape('Z', 'green', ['##.', '.##']), shape('Z', 'green', ['.#', '##', '#.']),
  shape('corner', 'slate', ['#.', '##']), shape('corner', 'slate', ['##', '.#']),
  shape('line5', 'crimson', ['#####']), shape('line5', 'crimson', ['#', '#', '#', '#', '#']),
  shape('bigL', 'navy', ['#..', '#..', '###']), shape('bigL', 'navy', ['###', '..#', '..#']),
  shape('plus', 'green', ['.#.', '###', '.#.']),
  shape('big', 'amber', ['###', '###', '###'])
];

// Family -> [level it appears at, starting weight, weight change per level after that]
export const FAMILIES = {
  dot: [1, 10, -1.5], line2: [1, 12, -1.5], line3: [1, 10, -.5], corner: [1, 9, -.5], square: [1, 9, 0],
  line4: [2, 7, .5], L: [2, 7, 1], T: [3, 7, 1], Z: [3, 6, 1],
  line5: [4, 3, 1], bigL: [5, 3, 1], plus: [6, 2, 1], big: [7, 2, 1]
};

export const LEVEL_SCORES = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200];
export function levelFor(score) {
  let level = 1;
  while (level < LEVEL_SCORES.length && score >= LEVEL_SCORES[level]) level++;
  return level;
}

export const emptyGrid = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(null));

// Pick a shape family by level weight first, then one of its rotations.
export function randomPiece(level = 1, rng = Math.random) {
  const pool = Object.entries(FAMILIES)
    .filter(([, [from]]) => level >= from)
    .map(([name, [from, weight, step]]) => [name, Math.max(2, weight + step * (level - from))]);
  let pick = rng() * pool.reduce((sum, [, w]) => sum + w, 0);
  const [family] = pool.find(([, w]) => (pick -= w) < 0) || pool[pool.length - 1];
  const list = SHAPES.filter(s => s.family === family);
  return SHAPES.indexOf(list[Math.floor(rng() * list.length)]);
}

// A fresh tray always has at least one piece that fits, if the board allows any.
export function dealTray(level = 1, grid = null, rng = Math.random) {
  let tray;
  for (let i = 0; i < 20; i++) {
    tray = [randomPiece(level, rng), randomPiece(level, rng), randomPiece(level, rng)];
    if (!grid || tray.some(id => fitsAnywhere(grid, id))) return tray;
  }
  const fitting = SHAPES.map((_, id) => id).filter(id => level >= FAMILIES[SHAPES[id].family][0] && fitsAnywhere(grid, id));
  if (fitting.length) tray[0] = fitting[Math.floor(rng() * fitting.length)];
  return tray;
}

export function canPlace(grid, id, row, col) {
  return SHAPES[id].cells.every(([r, c]) => {
    const y = row + r, x = col + c;
    return y >= 0 && y < SIZE && x >= 0 && x < SIZE && !grid[y][x];
  });
}

export function fitsAnywhere(grid, id) {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) if (canPlace(grid, id, r, c)) return true;
  return false;
}

export const isGameOver = (grid, tray) =>
  tray.some(id => id !== null) && !tray.some(id => id !== null && fitsAnywhere(grid, id));

export function fullLines(grid) {
  const rows = [], cols = [];
  for (let i = 0; i < SIZE; i++) {
    if (grid[i].every(Boolean)) rows.push(i);
    if (grid.every(row => row[i])) cols.push(i);
  }
  return { rows, cols };
}

// Places a piece and clears full lines. Returns null if the move is illegal.
export function place(grid, id, row, col, streak = 0) {
  if (!canPlace(grid, id, row, col)) return null;
  const next = grid.map(r => r.slice());
  const { cells, color } = SHAPES[id];
  cells.forEach(([r, c]) => { next[row + r][col + c] = color; });

  const { rows, cols } = fullLines(next);
  const lines = rows.length + cols.length;
  const cleared = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++)
      if (rows.includes(r) || cols.includes(c)) cleared.push({ r, c, color: next[r][c] });
  cleared.forEach(({ r, c }) => { next[r][c] = null; });

  const newStreak = lines ? streak + 1 : 0;
  // 1 per placed cell, 10 × lines² for clears, +5 for each consecutive clearing move.
  const gained = cells.length + (lines ? 10 * lines * lines + 5 * (newStreak - 1) : 0);
  return { grid: next, cleared, lines, streak: newStreak, gained };
}

// Rewarded-ad continue: free five rows, enough for every shape.
export function clearForContinue(grid) {
  return grid.map((row, r) => (r >= 1 && r <= 5 ? Array(SIZE).fill(null) : row.slice()));
}
