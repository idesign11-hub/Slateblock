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
  shape('Z', 'green', ['##.', '.##']), shape('Z', 'green', ['.#', '##', '#.'])
];

export const emptyGrid = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(null));

// Pick a shape family first so families with many rotations are not over-represented.
export function randomPiece(rng = Math.random) {
  const families = [...new Set(SHAPES.map(s => s.family))];
  const family = families[Math.floor(rng() * families.length)];
  const list = SHAPES.filter(s => s.family === family);
  return SHAPES.indexOf(list[Math.floor(rng() * list.length)]);
}

export const dealTray = rng => [randomPiece(rng), randomPiece(rng), randomPiece(rng)];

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

// Rewarded-ad continue: free the four middle rows.
export function clearForContinue(grid) {
  return grid.map((row, r) => (r >= 2 && r <= 5 ? Array(SIZE).fill(null) : row.slice()));
}
