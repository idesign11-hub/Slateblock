import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';

const id = family => G.SHAPES.findIndex(s => s.family === family);

test('bounds and collision', () => {
  const g = G.emptyGrid();
  assert.ok(G.canPlace(g, id('line4'), 0, 4));
  assert.ok(!G.canPlace(g, id('line4'), 0, 5));
  assert.ok(!G.canPlace(g, id('dot'), -1, 0));
  g[0][0] = 'navy';
  assert.equal(G.place(g, id('dot'), 0, 0), null);
});

test('row and column clear together with multi-line bonus', () => {
  const g = G.emptyGrid();
  for (let i = 1; i < 8; i++) g[0][i] = g[i][0] = 'navy';
  const r = G.place(g, id('dot'), 0, 0);
  assert.equal(r.lines, 2);
  assert.equal(r.cleared.length, 15);
  assert.equal(r.gained, 1 + 40);
  assert.ok(r.grid.flat().every(c => c === null));
});

test('game over only when no tray piece fits', () => {
  const g = G.emptyGrid().map((row, r) => row.map((_, c) => ((r + c) % 2 ? null : 'navy')));
  assert.ok(G.isGameOver(g, [id('line2'), id('square'), null]));
  assert.ok(!G.isGameOver(g, [id('line2'), id('dot'), null]));
});

test('continue always leaves room', () => {
  const full = G.emptyGrid().map(r => r.map(() => 'navy'));
  const g = G.clearForContinue(full);
  G.SHAPES.forEach((_, i) => assert.ok(G.fitsAnywhere(g, i)));
});

test('levels rise with score and unlock harder shapes', () => {
  assert.equal(G.levelFor(0), 1);
  assert.equal(G.levelFor(100), 2);
  assert.equal(G.levelFor(99999), 10);
  const families = level => new Set(Array.from({ length: 2000 }, () => G.SHAPES[G.randomPiece(level)].family));
  assert.ok(!families(1).has('big') && !families(1).has('line5'));
  assert.ok(families(10).has('big') && families(10).has('plus'));
});

test('a new tray always has a move when one exists', () => {
  const g = G.emptyGrid().map(r => r.map(() => 'navy'));
  g[3][3] = null;
  for (let i = 0; i < 50; i++) assert.ok(G.dealTray(10, g).some(id => G.fitsAnywhere(g, id)));
});
