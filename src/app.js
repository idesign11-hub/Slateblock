import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { AdMob } from '@capacitor-community/admob';
import * as G from './game.js';
import { createAds } from './ads.js';
import * as S from './sound.js';

const CONFIG = __CONFIG__;
const native = Capacitor.isNativePlatform();
const ads = createAds({ plugin: native ? AdMob : null, config: CONFIG.ads });
const $ = id => document.getElementById(id);

// Capacitor Preferences = Android SharedPreferences (backed up to the user's Google account by Android).
const store = {
  async get(key, fallback) {
    try { const { value } = await Preferences.get({ key }); return value === null ? fallback : JSON.parse(value); }
    catch { return fallback; }
  },
  set(key, value) { Preferences.set({ key, value: JSON.stringify(value) }).catch(() => {}); }
};

const defaults = () => ({ theme: 'neon', sound: true, music: true });
let state, best = 0, settings = defaults();
let selected = null, drag = null, locked = false;
const cellEls = [];

const newState = () => ({ grid: G.emptyGrid(), tray: G.dealTray(1), score: 0, streak: 0, continues: 0, over: false, record: false });
const save = () => store.set('game', state);

/* ---------- rendering ---------- */
function buildGrid() {
  for (let i = 0; i < G.SIZE * G.SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'cell';
    el.dataset.i = i;
    $('grid').append(el);
    cellEls.push(el);
  }
}

function renderGrid() {
  cellEls.forEach((el, i) => {
    const color = state.grid[Math.floor(i / G.SIZE)][i % G.SIZE];
    el.className = 'cell' + (color ? ` filled c-${color}` : '');
  });
}

function pieceEl(id) {
  const { cells, color } = G.SHAPES[id];
  const el = document.createElement('div');
  el.className = 'piece';
  el.style.setProperty('--cols', Math.max(...cells.map(c => c[1])) + 1);
  cells.forEach(([r, c]) => {
    const b = document.createElement('i');
    b.className = `c-${color}`;
    b.style.gridArea = `${r + 1} / ${c + 1}`;
    el.append(b);
  });
  return el;
}

function renderTray() {
  [...$('tray').children].forEach((slot, i) => {
    const id = state.tray[i];
    slot.replaceChildren();
    slot.className = 'slot';
    slot.disabled = id === null;
    if (id === null) return;
    slot.append(pieceEl(id));
    if (selected === i) slot.classList.add('selected');
    if (!G.fitsAnywhere(state.grid, id)) slot.classList.add('nofit');
  });
}

function renderScore() {
  $('score').textContent = state.score;
  $('best').textContent = best;
  const level = G.levelFor(state.score), from = G.LEVEL_SCORES[level - 1], next = G.LEVEL_SCORES[level];
  $('level').textContent = `Level ${level}`;
  $('level-next').textContent = next ? `${next - state.score} to level ${level + 1}` : 'Max level';
  $('level-bar').style.width = next ? `${Math.round(100 * (state.score - from) / (next - from))}%` : '100%';
}

const renderAll = () => { renderGrid(); renderTray(); renderScore(); };

/* ---------- moves ---------- */
let previewed = [];
function clearPreview() {
  previewed.forEach(([el, name]) => { el.className = name; });
  previewed = [];
}

function preview(id, row, col) {
  clearPreview();
  const result = G.place(state.grid, id, row, col);
  if (!result) return;
  const mark = (el, ...names) => { previewed.push([el, el.className]); el.classList.add(...names); };
  const color = `c-${G.SHAPES[id].color}`;
  G.SHAPES[id].cells.forEach(([r, c]) => mark(cellEls[(row + r) * 8 + col + c], 'ghost', color));
  result.cleared.forEach(({ r, c }) => mark(cellEls[r * 8 + c], 'willclear'));
}

function tryPlace(index, row, col) {
  if (locked || state.over) return false;
  const id = state.tray[index];
  if (id === null) return false;
  const result = G.place(state.grid, id, row, col, state.streak);
  if (!result) return false;

  clearPreview();
  const levelBefore = G.levelFor(state.score), hadRecord = state.record;
  state.grid = result.grid;
  state.streak = result.streak;
  state.score += result.gained;
  state.tray[index] = null;
  const level = G.levelFor(state.score);
  if (state.tray.every(p => p === null)) state.tray = G.dealTray(level, state.grid);
  selected = null;
  if (state.score > best) { state.record = best > 0; best = state.score; store.set('best', best); }
  save();
  renderAll();

  G.SHAPES[id].cells.forEach(([r, c]) => animate(cellEls[(row + r) * 8 + col + c], 'pop'));
  S.play('place');
  navigator.vibrate?.(8);

  if (result.lines) {
    S.play('clear', result.streak);
    result.cleared.forEach(({ r, c, color }) => animate(cellEls[r * 8 + c], 'clearing', `c-${color}`));
    burst(result.cleared);
    animate(document.querySelector('.board'), 'shake');
    const praise = result.lines > 2 ? 'Amazing!' : result.lines > 1 ? 'Great!' : result.streak > 1 ? `Combo ×${result.streak}` : 'Nice!';
    toast(`${praise} +${result.gained}`);
  }

  if (level > levelBefore) setTimeout(() => celebrate(`Level ${level}`, 'Tougher blocks incoming', 'level'), result.lines ? 500 : 150);
  else if (state.record && !hadRecord) setTimeout(() => celebrate('New Best!', 'You beat your record', 'record'), result.lines ? 500 : 150);

  if (G.isGameOver(state.grid, state.tray)) {
    state.over = true;
    save();
    ads.onGameOver(); // only counts and preloads; shows nothing
    locked = true;
    setTimeout(() => { locked = false; showGameOver(); }, result.lines ? 900 : 550);
  }
  return true;
}

function animate(el, ...names) {
  el.classList.remove(...names); void el.offsetWidth; el.classList.add(...names);
  el.addEventListener('animationend', () => el.classList.remove(...names), { once: true });
}

function burst(cells) {
  const box = $('fx');
  cells.forEach(({ r, c, color }, i) => {
    if (i % 2) return;
    for (let k = 0; k < 3; k++) {
      const bit = document.createElement('i');
      bit.className = `c-${color}`;
      bit.style.left = `${(c + .5) * 12.5}%`;
      bit.style.top = `${(r + .5) * 12.5}%`;
      bit.style.setProperty('--x', `${(Math.random() - .5) * 140}px`);
      bit.style.setProperty('--y', `${(Math.random() - .5) * 140}px`);
      box.append(bit);
      setTimeout(() => bit.remove(), 700);
    }
  });
}

function celebrate(title, text, sound) {
  $('banner-title').textContent = title;
  $('banner-text').textContent = text;
  animate($('banner'), 'show');
  S.play(sound);
}

let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1100);
}

/* ---------- drag and tap ---------- */
// Board position is measured once per drag; DOM work happens once per frame.
function dragTarget(x, y) {
  const { rect, step, w, h, lift } = drag;
  const left = x - (w * step) / 2, top = y - (h * step) / 2 - lift;
  const fx = (left - rect.left) / step, fy = (top - rect.top) / step;
  let col = Math.round(fx), row = Math.round(fy);
  if (!G.canPlace(state.grid, drag.id, row, col)) {
    // Magnet: snap to the closest free spot within one cell.
    let bestDist = .9;
    for (let r = row - 1; r <= row + 1; r++)
      for (let c = col - 1; c <= col + 1; c++) {
        const d = Math.hypot(r - fy, c - fx);
        if (d < bestDist && G.canPlace(state.grid, drag.id, r, c)) { bestDist = d; drag.snap = [r, c]; }
      }
    if (bestDist < .9) [row, col] = drag.snap;
  }
  return { left, top, row, col };
}

function drawDrag() {
  if (!drag) return;
  drag.frame = 0;
  const t = dragTarget(drag.x, drag.y);
  $('ghost').style.transform = `translate3d(${t.left + 2}px, ${t.top + 2}px, 0)`;
  const key = `${t.row},${t.col}`;
  if (key !== drag.key) { drag.key = key; preview(drag.id, t.row, t.col); }
}

function onDown(e) {
  const slot = e.target.closest('.slot');
  if (!slot || slot.disabled || locked || state.over || drag) return;
  e.preventDefault();
  const index = Number(slot.dataset.slot), id = state.tray[index];
  const cells = G.SHAPES[id].cells;
  const rect = $('grid').getBoundingClientRect(), step = rect.width / G.SIZE;
  drag = {
    index, id, pointer: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false,
    w: Math.max(...cells.map(c => c[1])) + 1, h: Math.max(...cells.map(c => c[0])) + 1,
    // The piece floats above the finger so it stays visible.
    rect, step, lift: e.pointerType === 'mouse' ? 0 : step * 1.6
  };
  const ghost = $('ghost');
  ghost.replaceChildren(pieceEl(id));
  ghost.style.setProperty('--drag-cell', `${step - 4}px`);
  ghost.hidden = false;
  slot.classList.add('dragging');
  S.play('pick');
  drawDrag();
}

function onMove(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.moved && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 8) drag.moved = true;
  drag.frame ||= requestAnimationFrame(drawDrag);
}

function onUp(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  cancelAnimationFrame(drag.frame);
  drag.x = e.clientX; drag.y = e.clientY;
  const d = drag, t = dragTarget(d.x, d.y);
  drag = null;
  $('ghost').hidden = true;
  clearPreview();
  if (e.type === 'pointercancel') return renderTray();
  if (!d.moved) { selected = selected === d.index ? null : d.index; return renderTray(); }
  if (!tryPlace(d.index, t.row, t.col)) { S.play('wrong'); renderTray(); }
}

$('grid').addEventListener('click', e => {
  const cell = e.target.closest('.cell');
  if (!cell || selected === null) return;
  const i = Number(cell.dataset.i);
  if (!tryPlace(selected, Math.floor(i / 8), i % 8)) { S.play('wrong'); toast('Does not fit there'); }
});

/* ---------- game over ---------- */
function showGameOver() {
  $('over-score').textContent = state.score;
  $('over-best').textContent = best;
  $('record').hidden = !state.record;
  $('btn-continue').hidden = state.continues >= CONFIG.ads.continuesPerGame;
  setOverButtons(false);
  $('over').showModal();
  S.play(state.record ? 'record' : 'lose');
  // Short delay so a tap meant for the board cannot land on an ad button.
  setTimeout(() => setOverButtons(true), 700);
}

function setOverButtons(on) {
  $('btn-continue').disabled = $('btn-retry').disabled = !on;
}

function startGame() {
  state = newState();
  selected = null;
  save();
  renderAll();
}

$('btn-retry').addEventListener('click', async () => {
  setOverButtons(false);
  S.pause();
  await ads.onRetry();
  S.resume();
  $('over').close();
  startGame();
});

$('btn-continue').addEventListener('click', async () => {
  setOverButtons(false);
  $('btn-continue-label').textContent = 'Loading…';
  S.pause();
  const granted = await ads.watchToContinue();
  S.resume();
  $('btn-continue-label').textContent = 'Watch Ad to Continue';
  if (!granted) { setOverButtons(true); return; }
  state.grid = G.clearForContinue(state.grid);
  if (G.isGameOver(state.grid, state.tray)) state.tray = G.dealTray(G.levelFor(state.score), state.grid);
  state.over = false;
  state.continues++;
  save();
  $('over').close();
  renderAll();
  toast('Board cleared. Keep going!');
});

$('over').addEventListener('cancel', e => e.preventDefault());

/* ---------- settings ---------- */
function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.querySelectorAll('[data-theme-choice]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.themeChoice === settings.theme)));
  $('btn-sound').setAttribute('aria-checked', String(settings.sound));
  $('btn-music').setAttribute('aria-checked', String(settings.music));
  S.prefs.sound = settings.sound;
  S.prefs.music = settings.music;
}
function change(key, value) {
  settings[key] = value;
  store.set('settings', settings);
  applySettings();
  if (key === 'music') S.syncMusic();
}
document.querySelectorAll('[data-theme-choice]').forEach(b => b.addEventListener('click', () => change('theme', b.dataset.themeChoice)));
$('btn-sound').addEventListener('click', () => change('sound', !settings.sound));
$('btn-music').addEventListener('click', () => change('music', !settings.music));

const openSettings = () => {
  $('btn-ad-privacy').hidden = !ads.privacyOptionsRequired;
  $('settings-note').hidden = true;
  $('ad-status').hidden = !(native && CONFIG.ads.testMode);
  $('ad-status').textContent = `Test build · ads: ${ads.status}`;
  $('settings').showModal();
};
$('btn-settings').addEventListener('click', openSettings);
$('btn-home-settings').addEventListener('click', openSettings);
$('btn-privacy').addEventListener('click', openSettings);
$('btn-close').addEventListener('click', () => $('settings').close());
$('btn-ad-privacy').addEventListener('click', () => ads.showPrivacyOptions()?.catch(() => {}));
$('btn-delete').addEventListener('click', () => $('confirm-delete').showModal());
$('btn-delete-no').addEventListener('click', () => $('confirm-delete').close());
$('btn-delete-yes').addEventListener('click', async () => {
  await Preferences.clear().catch(() => {});
  best = 0;
  settings = defaults();
  applySettings();
  S.syncMusic();
  startGame();
  renderHome();
  $('confirm-delete').close();
  $('settings-note').hidden = false;
});
$('link-privacy').href = CONFIG.privacyUrl;
$('link-email').href = `mailto:${CONFIG.contactEmail}?subject=${encodeURIComponent(CONFIG.appName + ' data deletion request')}`;

$('btn-new').addEventListener('click', () => {
  if (locked) return;
  if (state.score === 0) startGame(); else $('confirm-new').showModal();
});
$('btn-new-no').addEventListener('click', () => $('confirm-new').close());
$('btn-new-yes').addEventListener('click', () => { $('confirm-new').close(); startGame(); });
document.addEventListener('click', e => { if (e.target.closest('button:not(.slot)')) S.play('click'); });

/* ---------- home ---------- */
function renderHome() {
  $('home-best').textContent = best;
  $('home-level').textContent = G.levelFor(state.score);
  $('btn-play').textContent = state.score > 0 ? 'Continue' : 'Play';
}
function showHome() { renderHome(); $('home').hidden = false; }
$('btn-home').addEventListener('click', () => { if (!locked) showHome(); });
$('btn-play').addEventListener('click', () => {
  $('home').hidden = true;
  S.syncMusic();
  if (state.over) showGameOver();
});

if (native) {
  App.addListener('backButton', () => {
    const open = ['confirm-delete', 'confirm-new', 'settings'].map($).find(d => d.open);
    if (open) open.close();
    else if ($('home').hidden && !$('over').open) showHome();
    else App.minimizeApp();
  });
}

/* ---------- start ---------- */
(async () => {
  const shownAt = performance.now();
  buildGrid();
  best = await store.get('best', 0);
  settings = { ...settings, ...(await store.get('settings', {})) };
  if (settings.theme !== 'light') settings.theme = 'neon';
  applySettings();
  state = await store.get('game', null) || newState();
  renderAll();
  $('tray').addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  // Keyboard / accessibility activation of a tray slot.
  $('tray').addEventListener('click', e => {
    const slot = e.target.closest('.slot');
    if (slot && e.detail === 0) { selected = Number(slot.dataset.slot); renderTray(); }
  });
  await document.fonts.ready;
  // Short intro so the logo animation can finish.
  setTimeout(() => { $('loading').hidden = true; showHome(); }, Math.max(0, 1500 - (performance.now() - shownAt)));
  ads.init();
})();
