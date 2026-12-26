import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { AdMob } from '@capacitor-community/admob';
import * as G from './game.js';
import { createAds } from './ads.js';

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

let state, best = 0, settings = { theme: 'auto', sound: true };
let selected = null, drag = null, locked = false;
const cellEls = [];

const newState = () => ({ grid: G.emptyGrid(), tray: G.dealTray(), score: 0, streak: 0, continues: 0, over: false, record: false });
const save = () => store.set('game', state);

/* ---------- sound ---------- */
let audio;
function beep(freqs, dur = 0.09) {
  if (!settings.sound) return;
  try {
    audio ||= new AudioContext();
    freqs.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.07;
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
    });
  } catch { /* sound is optional */ }
}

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
}

const renderAll = () => { renderGrid(); renderTray(); renderScore(); };

/* ---------- moves ---------- */
function preview(id, row, col) {
  clearPreview();
  const result = G.place(state.grid, id, row, col);
  if (!result) return;
  G.SHAPES[id].cells.forEach(([r, c]) => cellEls[(row + r) * 8 + col + c].classList.add('ghost', `c-${G.SHAPES[id].color}`));
  result.cleared.forEach(({ r, c }) => cellEls[r * 8 + c].classList.add('willclear'));
}

function clearPreview() { renderGrid(); }

function tryPlace(index, row, col) {
  if (locked || state.over) return false;
  const id = state.tray[index];
  if (id === null) return false;
  const result = G.place(state.grid, id, row, col, state.streak);
  if (!result) return false;

  state.grid = result.grid;
  state.streak = result.streak;
  state.score += result.gained;
  state.tray[index] = null;
  if (state.tray.every(p => p === null)) state.tray = G.dealTray();
  selected = null;
  if (state.score > best) { best = state.score; state.record = true; store.set('best', best); }
  save();
  renderAll();

  if (result.lines) {
    beep([523, 659, 784], 0.16);
    result.cleared.forEach(({ r, c, color }) => {
      const el = cellEls[r * 8 + c];
      el.classList.add('clearing', `c-${color}`);
      el.addEventListener('animationend', () => el.classList.remove('clearing', `c-${color}`), { once: true });
    });
    toast(result.lines > 1 ? `${result.lines} lines! +${result.gained}` : `+${result.gained}`);
  } else beep([330]);

  if (G.isGameOver(state.grid, state.tray)) {
    state.over = true;
    save();
    ads.onGameOver(); // only counts and preloads; shows nothing
    locked = true;
    setTimeout(() => { locked = false; showGameOver(); }, result.lines ? 700 : 450);
  }
  return true;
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
function dragTarget(e) {
  const rect = $('grid').getBoundingClientRect();
  const step = rect.width / G.SIZE;
  const { w, h } = drag;
  // The piece floats above the finger so it stays visible.
  const lift = e.pointerType === 'mouse' ? 0 : step * 1.6;
  const left = e.clientX - (w * step) / 2, top = e.clientY - (h * step) / 2 - lift;
  return { left, top, step, col: Math.round((left - rect.left) / step), row: Math.round((top - rect.top) / step) };
}

function onDown(e) {
  const slot = e.target.closest('.slot');
  if (!slot || slot.disabled || locked || state.over || drag) return;
  const index = Number(slot.dataset.slot), id = state.tray[index];
  const cells = G.SHAPES[id].cells;
  drag = {
    index, id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
    w: Math.max(...cells.map(c => c[1])) + 1, h: Math.max(...cells.map(c => c[0])) + 1
  };
}

function onMove(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
  const t = dragTarget(e), ghost = $('ghost');
  if (!drag.moved) {
    drag.moved = true;
    selected = null; renderTray();
    ghost.replaceChildren(pieceEl(drag.id));
    ghost.style.setProperty('--drag-cell', `${t.step - 4}px`);
    ghost.hidden = false;
    $('tray').children[drag.index].classList.add('dragging');
  }
  ghost.style.transform = `translate(${t.left + 2}px, ${t.top + 2}px)`;
  preview(drag.id, t.row, t.col);
}

function onUp(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const d = drag, t = dragTarget(e);
  drag = null;
  $('ghost').hidden = true;
  if (e.type === 'pointercancel') { clearPreview(); renderTray(); return; }
  if (!d.moved) { selected = selected === d.index ? null : d.index; renderTray(); return; }
  drag = d;
  const final = dragTarget(e);
  drag = null;
  if (!tryPlace(d.index, final.row, final.col)) { clearPreview(); renderTray(); }
}

$('grid').addEventListener('click', e => {
  const cell = e.target.closest('.cell');
  if (!cell || selected === null) return;
  const i = Number(cell.dataset.i);
  if (!tryPlace(selected, Math.floor(i / 8), i % 8)) toast('Does not fit there');
});

/* ---------- game over ---------- */
function showGameOver() {
  $('over-score').textContent = state.score;
  $('over-best').textContent = best;
  $('record').hidden = !state.record;
  $('btn-continue').hidden = state.continues >= CONFIG.ads.continuesPerGame;
  setOverButtons(false);
  $('over').showModal();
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
  await ads.onRetry();
  $('over').close();
  startGame();
});

$('btn-continue').addEventListener('click', async () => {
  setOverButtons(false);
  $('btn-continue-label').textContent = 'Loading…';
  const granted = await ads.watchToContinue();
  $('btn-continue-label').textContent = 'Watch Ad to Continue';
  if (!granted) { setOverButtons(true); return; }
  state.grid = G.clearForContinue(state.grid);
  if (G.isGameOver(state.grid, state.tray)) state.tray = G.dealTray();
  state.over = false;
  state.continues++;
  save();
  $('over').close();
  renderAll();
  toast('Board cleared. Keep going!');
});

$('over').addEventListener('cancel', e => e.preventDefault());

/* ---------- settings ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const theme = settings.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-theme-choice]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.themeChoice === settings.theme)));
  $('btn-sound').setAttribute('aria-checked', String(settings.sound));
}
dark.addEventListener('change', applyTheme);

document.querySelectorAll('[data-theme-choice]').forEach(b => b.addEventListener('click', () => {
  settings.theme = b.dataset.themeChoice; store.set('settings', settings); applyTheme();
}));
$('btn-sound').addEventListener('click', () => {
  settings.sound = !settings.sound; store.set('settings', settings); applyTheme(); beep([440]);
});

const openSettings = () => {
  $('btn-ad-privacy').hidden = !ads.privacyOptionsRequired;
  $('settings-note').hidden = true;
  $('settings').showModal();
};
$('btn-settings').addEventListener('click', openSettings);
$('btn-privacy').addEventListener('click', openSettings);
$('btn-close').addEventListener('click', () => $('settings').close());
$('btn-ad-privacy').addEventListener('click', () => ads.showPrivacyOptions()?.catch(() => {}));
$('btn-delete').addEventListener('click', () => $('confirm-delete').showModal());
$('btn-delete-no').addEventListener('click', () => $('confirm-delete').close());
$('btn-delete-yes').addEventListener('click', async () => {
  await Preferences.clear().catch(() => {});
  best = 0;
  settings = { theme: 'auto', sound: true };
  applyTheme();
  startGame();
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

if (native) {
  App.addListener('backButton', () => {
    const open = ['confirm-delete', 'confirm-new', 'settings'].map($).find(d => d.open);
    if (open) open.close(); else App.minimizeApp();
  });
}

/* ---------- start ---------- */
(async () => {
  buildGrid();
  best = await store.get('best', 0);
  settings = { ...settings, ...(await store.get('settings', {})) };
  applyTheme();
  state = await store.get('game', null) || newState();
  renderAll();
  $('tray').addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  // Keyboard / accessibility activation of a tray slot.
  $('tray').addEventListener('click', e => {
    const slot = e.target.closest('.slot');
    if (slot && e.detail === 0) { selected = Number(slot.dataset.slot); renderTray(); }
  });
  if (state.over) showGameOver();
  ads.init();
})();
