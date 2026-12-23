// Browser UI for Nine Holes. Game rules live in game.js; this file only renders and handles input.
import {
  createGame, applyAction, legalActions, phase, targetsFrom, undo, other, gameOptions, PIECES_PER_PLAYER,
} from './game.js';

const STORAGE_KEY = 'nineholes:v1';

export const THEMES = [
  { id: 'paper', name: 'Paper', bg: '#f4ecdc', x: '#d62f2f', o: '#1f5fd1', meta: '#f4ecdc' },
  { id: 'midnight', name: 'Midnight Neon', bg: 'radial-gradient(circle,#18224a,#05070f)', x: '#ff3d5a', o: '#3d8bff', meta: '#070b1a' },
  { id: 'walnut', name: 'Walnut', bg: 'linear-gradient(135deg,#8a5a33,#a56d3f,#7d4f2b)', x: '#e0402e', o: '#3f7fe0', meta: '#2b1a10' },
  { id: 'chalk', name: 'Chalkboard', bg: '#24463a', x: '#ff6b6b', o: '#6ba8ff', meta: '#1f3a2e' },
  { id: 'sakura', name: 'Sakura', bg: 'linear-gradient(135deg,#fff7fa,#f9dbe6)', x: '#e2334f', o: '#3767d6', meta: '#fdeef3' },
  { id: 'arctic', name: 'Arctic Glass', bg: 'linear-gradient(135deg,#ffffff,#d6e5f1)', x: '#e5383b', o: '#1e63d6', meta: '#e8f1f8' },
  { id: 'sunset', name: 'Sunset', bg: 'linear-gradient(170deg,#ff9a5a,#ff5e7e,#8e3b9e)', x: '#ff4b4b', o: '#4b8dff', meta: '#2a1240' },
];

const DEFAULTS = {
  theme: 'paper',
  names: { X: 'Red', O: 'Blue' },
  scores: { X: 0, O: 0, draws: 0 },
  settings: { moveRule: 'adjacent', diagonals: false, starter: 'alternate', sound: true, hints: true },
  lastStarter: null,
  lastLoser: null,
  actions: null, // current game's action list, for resuming after reload
  gameOptions: null,
};

// ---------- persistence ----------
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return structuredClone(DEFAULTS);
    return {
      ...structuredClone(DEFAULTS), ...raw,
      names: { ...DEFAULTS.names, ...raw.names },
      scores: { ...DEFAULTS.scores, ...raw.scores },
      settings: { ...DEFAULTS.settings, ...raw.settings },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}
function save() {
  state.actions = game.history.map(({ type, from, to }) => ({ type, from, to }));
  state.gameOptions = gameOptions(game);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode: ignore */ }
}

function restoreGame() {
  if (!state.actions || !state.gameOptions) return null;
  try {
    let g = createGame(state.gameOptions);
    for (const a of state.actions) g = applyAction(g, a);
    return g.status === 'playing' ? g : null;
  } catch {
    return null;
  }
}

// ---------- state ----------
const state = load();
let game = restoreGame() ?? newGameState();
let selected = null; // index of the piece chosen to move
let resultShown = false;
let drag = null; // a piece being dragged in the move phase (pointer state, see onPointerDown)
let suppressClick = false; // set briefly after a drag so its trailing click is ignored

function chooseStarter() {
  const { starter } = state.settings;
  if (starter === 'X' || starter === 'O') return starter;
  if (starter === 'loser' && state.lastLoser) return state.lastLoser;
  return state.lastStarter ? other(state.lastStarter) : 'X';
}
function newGameState() {
  const firstPlayer = chooseStarter();
  state.lastStarter = firstPlayer;
  return createGame({ firstPlayer, moveRule: state.settings.moveRule, diagonals: state.settings.diagonals });
}

// ---------- DOM ----------
const $ = (sel) => document.querySelector(sel);
const boardEl = $('#board');
const statusEl = $('#status');
const phaseEl = $('#phase');
const winLineEl = $('#win-line');
const cells = [];

const SVG_NS = 'http://www.w3.org/2000/svg';
function pieceSvg(player, cls = 'piece') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  if (player === 'X') {
    for (const d of ['M22 22 78 78', 'M78 22 22 78']) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'x-stroke');
      svg.append(p);
    }
  } else {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('cx', '50'); c.setAttribute('cy', '50'); c.setAttribute('r', '27');
    c.setAttribute('class', 'o-stroke');
    svg.append(c);
  }
  return svg;
}

function buildBoard() {
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.index = String(i);
    cell.setAttribute('role', 'gridcell');
    cell.addEventListener('click', () => { if (!suppressClick) onCell(i); });
    cell.addEventListener('keydown', (e) => onCellKey(e, i));
    cell.addEventListener('pointerdown', (e) => onPointerDown(e, i));
    boardEl.append(cell);
    cells.push(cell);
  }
}

const label = (p) => state.names[p] || (p === 'X' ? 'Red' : 'Blue');
const pos = (i) => `row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}`;

// ---------- rendering ----------
function render({ enter = null, moved = null } = {}) {
  const ph = phase(game);
  const actions = legalActions(game);
  const dropSet = new Set(actions.filter((a) => a.type === 'drop').map((a) => a.to));
  const movableSet = new Set(actions.filter((a) => a.type === 'move').map((a) => a.from));
  const targets = new Set(selected !== null ? targetsFrom(game, selected) : []);

  // FLIP for a moved piece: remember where it started (the drop point when it was dragged).
  const fromRect = moved ? (moved.fromRect ?? cells[moved.from].getBoundingClientRect()) : null;

  cells.forEach((cell, i) => {
    const owner = game.board[i];
    cell.replaceChildren();
    cell.className = 'cell';
    if (owner) {
      const svg = pieceSvg(owner);
      if (enter === i) svg.classList.add('enter');
      cell.append(svg);
    }
    const playing = game.status === 'playing';
    const canDrop = playing && ph === 'drop' && dropSet.has(i);
    const canPick = playing && ph === 'move' && movableSet.has(i);
    const isTarget = playing && targets.has(i);
    if (canDrop || isTarget) {
      cell.append(pieceSvg(game.turn, 'ghost'));
      cell.classList.add('playable');
    }
    if (canDrop) cell.classList.add('dropping');
    if (canPick) cell.classList.add('movable');
    if (isTarget) cell.classList.add(state.settings.hints ? 'target' : 'hidden-target', `for-${game.turn}`);
    if (selected === i) cell.classList.add('selected');
    if (drag?.active && drag.from === i) cell.classList.add('lifted');
    if (game.winLine?.includes(i)) cell.classList.add('win');
    cell.disabled = !(canDrop || canPick || isTarget || selected === i);
    cell.setAttribute('aria-label', `${pos(i)}: ${owner ? label(owner) + ' ' + owner : 'empty'}${selected === i ? ', selected' : ''}`);
  });

  if (moved && fromRect) {
    const piece = cells[moved.to].querySelector('.piece');
    const toRect = cells[moved.to].getBoundingClientRect();
    if (piece) {
      piece.style.transition = 'none';
      piece.style.transform = `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px)`;
      piece.getBoundingClientRect();
      piece.style.transition = 'transform .38s cubic-bezier(.2,.9,.3,1.15)';
      piece.style.transform = '';
      piece.addEventListener('transitionend', () => { piece.style.transition = ''; }, { once: true });
    }
  }

  // Dashed diagonal guides follow the current game's rule, not the pending setting.
  boardEl.classList.toggle('diagonals', game.diagonals);
  // The board's border shows whose turn it is; it goes neutral when the game ends.
  for (const p of ['X', 'O']) boardEl.classList.toggle(`turn-${p}`, game.status === 'playing' && game.turn === p);

  // Win line across the three holes (cell centres sit at 50/150/250 in the 300 viewBox).
  if (game.winLine) {
    const c = (i) => [50 + (i % 3) * 100, 50 + Math.floor(i / 3) * 100];
    const [a, b] = [c(game.winLine[0]), c(game.winLine[2])];
    // Extend the line a little past both end holes, along its own direction.
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const pad = 28;
    const d = `M${a[0] - ux * pad} ${a[1] - uy * pad}L${b[0] + ux * pad} ${b[1] + uy * pad}`;
    winLineEl.setAttribute('d', d);
    winLineEl.setAttribute('class', `win-line show ${game.winner}`);
  } else {
    winLineEl.setAttribute('d', '');
    winLineEl.setAttribute('class', 'win-line');
  }

  // Players
  for (const p of ['X', 'O']) {
    const card = $(`.player-${p.toLowerCase()}`);
    card.classList.toggle('active', game.status === 'playing' && game.turn === p);
    const hand = card.querySelector('.hand');
    hand.replaceChildren(...Array.from({ length: PIECES_PER_PLAYER }, (_, k) => {
      const dot = document.createElement('i');
      if (k < game.placed[p]) dot.className = 'used';
      return dot;
    }));
    hand.setAttribute('aria-label', `${PIECES_PER_PLAYER - game.placed[p]} pieces in hand`);
    const nameInput = $(`#name-${p}`);
    if (document.activeElement !== nameInput) nameInput.value = state.names[p];
    $(`#score-${p}`).textContent = String(state.scores[p]);
  }
  $('#score-draws').textContent = String(state.scores.draws);

  // Status
  statusEl.replaceChildren();
  const who = (p) => Object.assign(document.createElement('span'), { className: `who-${p}`, textContent: label(p) });
  if (game.status === 'won') {
    statusEl.append(who(game.winner), ' wins!');
    phaseEl.textContent = 'Game over';
  } else if (game.status === 'draw') {
    statusEl.append(game.drawReason === 'repetition' ? 'Draw by repetition' : 'Draw: nobody can move');
    phaseEl.textContent = 'Game over';
  } else {
    let msg;
    if (ph === 'drop') msg = ` drop a piece (${PIECES_PER_PLAYER - game.placed[game.turn]} left)`;
    else if (selected === null) msg = ' pick a piece to move';
    else msg = ' choose where to move it';
    statusEl.append(who(game.turn), ':' + msg);
    if (game.lastSkip) statusEl.append(` (${label(game.lastSkip)} was blocked and passes)`);
    const diag = game.diagonals ? ' - diagonals win' : '';
    phaseEl.textContent = ph === 'drop' ? `Drop phase${diag}` : `Move phase - ${game.moveRule}${diag}`;
  }

  $('#btn-undo').disabled = game.history.length === 0;
}

// ---------- input ----------
function onCell(i) {
  if (game.status !== 'playing') return;
  const ph = phase(game);
  if (ph === 'drop') {
    if (game.board[i] !== null) return shake(i);
    commit({ type: 'drop', to: i }, { enter: i });
    return;
  }
  if (game.board[i] === game.turn) {
    // Select, or deselect when clicking the selected piece again.
    selected = selected === i ? null : i;
    if (selected !== null && targetsFrom(game, i).length === 0) { shake(i); selected = null; }
    sound('select');
    render();
    focusCell(selected ?? i);
    return;
  }
  if (selected !== null && game.board[i] === null && targetsFrom(game, selected).includes(i)) {
    const from = selected;
    selected = null;
    commit({ type: 'move', from, to: i }, { moved: { from, to: i } });
    return;
  }
  shake(i);
}

// ---------- dragging (move phase; mouse, pen and touch via pointer events) ----------
const DRAG_THRESHOLD = 6; // px the pointer must travel before a press becomes a drag

function cellAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest('.cell');
  return el && boardEl.contains(el) ? Number(el.dataset.index) : null;
}

function onPointerDown(e, i) {
  if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
  if (game.status !== 'playing' || phase(game) !== 'move') return;
  if (game.board[i] !== game.turn || targetsFrom(game, i).length === 0) return;
  suppressClick = false;
  drag = { from: i, id: e.pointerId, x0: e.clientX, y0: e.clientY, active: false, el: null, over: null };
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
}

function startDrag() {
  drag.active = true;
  selected = drag.from;
  sound('select');
  render();
  const rect = cells[drag.from].getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'drag-piece';
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
  el.append(pieceSvg(game.turn));
  document.body.append(el);
  document.body.classList.add('dragging');
  drag.el = el;
}

function placeDragPiece(x, y) {
  const { el } = drag;
  el.style.left = `${x - el.offsetWidth / 2}px`;
  el.style.top = `${y - el.offsetHeight / 2}px`;
}

function onPointerMove(e) {
  if (e.pointerId !== drag.id) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_THRESHOLD) return;
    startDrag();
  }
  e.preventDefault();
  placeDragPiece(e.clientX, e.clientY);
  const at = cellAt(e.clientX, e.clientY);
  const over = at !== null && targetsFrom(game, drag.from).includes(at) ? at : null;
  if (over !== drag.over) {
    if (drag.over !== null) cells[drag.over].classList.remove('drag-over');
    if (over !== null) cells[over].classList.add('drag-over');
    drag.over = over;
  }
}

function endDrag() {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerCancel);
  document.body.classList.remove('dragging');
  const d = drag;
  drag = null;
  if (d.active) {
    // The browser may still fire a click for this press; it must not toggle the selection.
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 350);
  }
  return d;
}

/** Slide the floating piece back to its hole, then drop it. */
function returnDragPiece(d) {
  const { el } = d;
  const home = cells[d.from].getBoundingClientRect();
  el.classList.add('returning');
  el.style.left = `${home.left}px`;
  el.style.top = `${home.top}px`;
  cells[d.from].classList.add('lifted');
  setTimeout(() => { el.remove(); cells[d.from].classList.remove('lifted'); }, 220);
}

function onPointerUp(e) {
  if (e.pointerId !== drag.id) return;
  const d = endDrag();
  if (!d.active) return; // a plain press: the click handler deals with it
  const to = cellAt(e.clientX, e.clientY);
  if (to !== null && targetsFrom(game, d.from).includes(to)) {
    const fromRect = d.el.getBoundingClientRect();
    d.el.remove();
    selected = null;
    commit({ type: 'move', from: d.from, to }, { moved: { from: d.from, to, fromRect } });
    return;
  }
  if (to === d.from) {
    // Dropped back where it started: leave it selected, as a tap would.
    d.el.remove();
    render();
    focusCell(d.from);
    return;
  }
  selected = null;
  render();
  returnDragPiece(d);
  sound('nope');
}

function onPointerCancel(e) {
  if (e.pointerId !== drag.id) return;
  const d = endDrag();
  if (!d.active) return;
  selected = null;
  render();
  returnDragPiece(d);
}

function commit(action, renderOpts) {
  game = applyAction(game, action);
  sound(action.type);
  if (game.status !== 'playing') finishGame();
  save();
  render(renderOpts);
  if (game.status === 'playing') focusFirstPlayable(action.to);
}

function finishGame() {
  if (game.status === 'won') {
    state.scores[game.winner] += 1;
    state.lastLoser = other(game.winner);
    bump(`#score-${game.winner}`);
    sound('win');
    confetti(game.winner);
  } else {
    state.scores.draws += 1;
    state.lastLoser = null;
    sound('draw');
  }
  resultShown = false;
  setTimeout(showResult, 900);
}

function showResult() {
  if (resultShown || game.status === 'playing') return;
  resultShown = true;
  const dlg = $('#dlg-result');
  const mark = $('#result-mark');
  dlg.classList.remove('X', 'O');
  mark.replaceChildren();
  if (game.status === 'won') {
    dlg.classList.add(game.winner);
    mark.append(pieceSvg(game.winner, 'piece enter'));
    $('#result-title').textContent = `${label(game.winner)} wins!`;
    const step = game.winLine[1] - game.winLine[0];
    const kind = { 1: 'a row', 3: 'a column' }[step] ?? 'a diagonal';
    $('#result-detail').textContent = `Three in ${kind} after ${game.history.length} turns.`;
  } else {
    $('#result-title').textContent = "It's a draw";
    $('#result-detail').textContent = game.drawReason === 'repetition'
      ? 'The same position came up three times.'
      : 'Neither player can move.';
  }
  dlg.showModal();
  $('#btn-again').focus();
}

function newGame() {
  game = newGameState();
  selected = null;
  resultShown = true;
  save();
  render();
  focusFirstPlayable(4);
}

function onUndo() {
  if (game.history.length === 0) return;
  const wasOver = game.status !== 'playing';
  if (wasOver) {
    // Take back the result that the last move recorded.
    if (game.status === 'won') state.scores[game.winner] = Math.max(0, state.scores[game.winner] - 1);
    else state.scores.draws = Math.max(0, state.scores.draws - 1);
    resultShown = true;
  }
  game = undo(game);
  selected = null;
  sound('undo');
  save();
  render();
}

function shake(i) {
  const c = cells[i];
  c.classList.remove('shake');
  void c.offsetWidth;
  c.classList.add('shake');
  sound('nope');
}

function focusCell(i) { if (i !== null && !cells[i].disabled) cells[i].focus(); }
function focusFirstPlayable(prefer) {
  if (!boardEl.contains(document.activeElement) && document.activeElement !== document.body) return;
  // Keep keyboard focus close to where the player just acted.
  const dist = (k) => Math.abs((k % 3) - (prefer % 3)) + Math.abs(Math.floor(k / 3) - Math.floor(prefer / 3));
  const open = cells.map((c, k) => k).filter((k) => !cells[k].disabled).sort((a, b) => dist(a) - dist(b));
  if (open.length) cells[open[0]].focus();
}

function onCellKey(e, i) {
  const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
  if (e.key === 'Escape' && selected !== null) { selected = null; render(); focusCell(i); return; }
  if (!(e.key in moves)) return;
  e.preventDefault();
  let j = i;
  for (let step = 0; step < 3; step++) {
    const n = j + moves[e.key];
    const sameRow = Math.floor(n / 3) === Math.floor(j / 3);
    if (n < 0 || n > 8 || (Math.abs(moves[e.key]) === 1 && !sameRow)) return;
    j = n;
    if (!cells[j].disabled) { cells[j].focus(); return; }
  }
}

// ---------- effects ----------
function bump(sel) {
  const el = $(sel);
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function confetti(player) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const style = getComputedStyle(document.documentElement);
  const colors = [style.getPropertyValue(player === 'X' ? '--x' : '--o'), style.getPropertyValue('--accent'), '#ffd166', '#ffffff'];
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let k = 0; k < 90; k++) {
    const bit = document.createElement('i');
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = colors[k % colors.length];
    bit.style.setProperty('--dx', `${(Math.random() - 0.5) * 240}px`);
    bit.style.setProperty('--rot', `${360 + Math.random() * 720}deg`);
    bit.style.setProperty('--dur', `${1.8 + Math.random() * 1.6}s`);
    bit.style.setProperty('--delay', `${Math.random() * 0.4}s`);
    box.append(bit);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 4200);
}

let audio = null;
function sound(kind) {
  if (!state.settings.sound) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const tones = {
      drop: [[game.turn === 'X' ? 520 : 440, 0.09]],
      move: [[392, 0.07], [523, 0.08]],
      select: [[660, 0.05]],
      undo: [[330, 0.07], [262, 0.08]],
      nope: [[150, 0.08]],
      win: [[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.25]],
      draw: [[392, 0.14], [349, 0.2]],
    }[kind] ?? [];
    let t = audio.currentTime;
    for (const [freq, dur] of tones) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = kind === 'nope' ? 'square' : 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur * 0.9;
    }
  } catch { /* audio unavailable */ }
}

// ---------- themes & settings ----------
function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  state.theme = theme.id;
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.meta);
  document.querySelectorAll('.theme-card').forEach((card) => {
    card.setAttribute('aria-checked', String(card.dataset.theme === theme.id));
  });
}

function buildThemes() {
  const grid = $('#theme-grid');
  for (const t of THEMES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'theme-card';
    card.dataset.theme = t.id;
    card.setAttribute('role', 'radio');
    const sw = document.createElement('span');
    sw.className = 'theme-swatch';
    sw.style.background = t.bg;
    const bx = Object.assign(document.createElement('b'), { textContent: 'X' });
    bx.style.color = t.x;
    const bo = Object.assign(document.createElement('b'), { textContent: 'O' });
    bo.style.color = t.o;
    sw.append(bx, bo);
    const name = Object.assign(document.createElement('span'), { className: 'theme-name', textContent: t.name });
    card.append(sw, name);
    card.addEventListener('click', () => { applyTheme(t.id); save(); });
    grid.append(card);
  }
}

function syncSettingsForm() {
  const form = $('#settings-form');
  for (const [k, v] of Object.entries(state.settings)) {
    const inputs = form.elements[k];
    if (!inputs) continue;
    if (inputs instanceof RadioNodeList) inputs.value = v;
    else inputs.checked = Boolean(v);
  }
}

function wire() {
  $('#btn-new').addEventListener('click', newGame);
  $('#btn-again').addEventListener('click', () => { $('#dlg-result').close(); newGame(); });
  $('#btn-undo').addEventListener('click', onUndo);
  $('#btn-themes').addEventListener('click', () => $('#dlg-themes').showModal());
  $('#btn-rules').addEventListener('click', () => $('#dlg-rules').showModal());
  $('#btn-settings').addEventListener('click', () => { syncSettingsForm(); $('#dlg-settings').showModal(); });
  $('#btn-reset-scores').addEventListener('click', () => {
    if (!confirm('Reset all scores to zero?')) return;
    state.scores = { X: 0, O: 0, draws: 0 };
    save();
    render();
  });
  document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  const form = $('#settings-form');
  form.addEventListener('change', () => {
    state.settings = {
      moveRule: form.elements.moveRule.value,
      diagonals: form.elements.diagonals.checked,
      starter: form.elements.starter.value,
      sound: form.elements.sound.checked,
      hints: form.elements.hints.checked,
    };
    // Before anyone has moved, a rule change can apply straight away.
    if (game.history.length === 0) {
      game = createGame({ firstPlayer: game.firstPlayer, moveRule: state.settings.moveRule, diagonals: state.settings.diagonals });
    }
    save();
    render();
  });

  for (const p of ['X', 'O']) {
    const input = $(`#name-${p}`);
    input.addEventListener('input', () => { state.names[p] = input.value.trim().slice(0, 16); save(); render(); });
    input.addEventListener('blur', () => { if (!state.names[p]) { state.names[p] = DEFAULTS.names[p]; save(); render(); } });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  }
}

// ---------- boot ----------
buildBoard();
buildThemes();
applyTheme(state.theme);
wire();
save();
render();

// Exposed for end-to-end tests and the curious.
window.nineholes = { get game() { return game; } };
