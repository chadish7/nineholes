// Pure Nine Holes game logic. No DOM access, so it runs in the browser and in Node tests.
//
// Board: 9 cells indexed 0..8, row-major.
//   0 1 2
//   3 4 5
//   6 7 8
// Each cell is null, 'X' or 'O'.

export const PIECES_PER_PLAYER = 3;

/** Lines that win in traditional Nine Holes: rows and columns only. */
export const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
];

/** Extra winning lines for the diagonal variant. Movement is unaffected. */
export const DIAGONAL_LINES = [[0, 4, 8], [2, 4, 6]];

/** The winning lines for a game's options. */
export function winLines({ diagonals = false } = {}) {
  return diagonals ? [...WIN_LINES, ...DIAGONAL_LINES] : WIN_LINES;
}

/** Orthogonal neighbours along the board's lines. */
export const ADJACENT = [
  [1, 3], [0, 2, 4], [1, 5],
  [0, 4, 6], [1, 3, 5, 7], [2, 4, 8],
  [3, 7], [4, 6, 8], [5, 7],
];

/** Movement rules: 'adjacent' (traditional) or 'anywhere' (documented variant). */
export const MOVE_RULES = ['adjacent', 'anywhere'];

/** A position that recurs this many times with the same player to move is a draw. */
export const REPETITION_LIMIT = 3;

export const other = (player) => (player === 'X' ? 'O' : 'X');

export function createGame({ firstPlayer = 'X', moveRule = 'adjacent', diagonals = false } = {}) {
  if (firstPlayer !== 'X' && firstPlayer !== 'O') throw new Error(`bad firstPlayer: ${firstPlayer}`);
  if (!MOVE_RULES.includes(moveRule)) throw new Error(`bad moveRule: ${moveRule}`);
  if (typeof diagonals !== 'boolean') throw new Error(`bad diagonals: ${diagonals}`);
  const game = {
    board: Array(9).fill(null),
    turn: firstPlayer,
    firstPlayer,
    moveRule,
    diagonals, // true: diagonal lines also win

    placed: { X: 0, O: 0 },
    status: 'playing', // 'playing' | 'won' | 'draw'
    winner: null,
    winLine: null,
    drawReason: null,
    history: [], // actions, for undo and replay
    positions: {}, // position key -> count, for repetition draws
    lastSkip: null, // player whose turn was skipped because they had no legal move
  };
  game.positions[positionKey(game)] = 1;
  return game;
}

export function positionKey(game) {
  return game.board.map((c) => c ?? '.').join('') + game.turn;
}

/** 'drop' while the player to move still has pieces in hand, otherwise 'move'. */
export function phase(game) {
  return game.placed[game.turn] < PIECES_PER_PLAYER ? 'drop' : 'move';
}

export function findWinLine(board, player, lines = WIN_LINES) {
  return lines.find((line) => line.every((i) => board[i] === player)) ?? null;
}

/** Game options needed to recreate a game from scratch (for undo and saving). */
export function gameOptions(game) {
  return { firstPlayer: game.firstPlayer, moveRule: game.moveRule, diagonals: game.diagonals };
}

/** Empty cells a piece at `from` may move to under the game's move rule. */
export function targetsFrom(game, from) {
  if (game.board[from] !== game.turn) return [];
  const candidates = game.moveRule === 'adjacent' ? ADJACENT[from] : [...Array(9).keys()];
  return candidates.filter((i) => game.board[i] === null);
}

/** All legal actions for the player to move. */
export function legalActions(game) {
  if (game.status !== 'playing') return [];
  if (phase(game) === 'drop') {
    return game.board.flatMap((c, i) => (c === null ? [{ type: 'drop', to: i }] : []));
  }
  return game.board.flatMap((c, from) =>
    c === game.turn ? targetsFrom(game, from).map((to) => ({ type: 'move', from, to })) : []);
}

function isLegal(game, action) {
  return legalActions(game).some((a) => a.type === action.type && a.to === action.to && a.from === action.from);
}

function clone(game) {
  return {
    ...game,
    board: [...game.board],
    placed: { ...game.placed },
    history: [...game.history],
    positions: { ...game.positions },
    winLine: game.winLine ? [...game.winLine] : null,
  };
}

/**
 * Apply an action and return the new game state. The input is never mutated.
 * Throws on an illegal action.
 */
export function applyAction(game, action) {
  if (game.status !== 'playing') throw new Error('game is over');
  if (!isLegal(game, action)) throw new Error(`illegal action: ${JSON.stringify(action)}`);

  const next = clone(game);
  const player = next.turn;
  if (action.type === 'drop') {
    next.board[action.to] = player;
    next.placed[player] += 1;
  } else {
    next.board[action.from] = null;
    next.board[action.to] = player;
  }
  next.history.push({ ...action, player });
  next.lastSkip = null;

  const line = findWinLine(next.board, player, winLines(next));
  if (line) {
    next.status = 'won';
    next.winner = player;
    next.winLine = line;
    return next;
  }

  next.turn = other(player);
  // In the move phase a player can be boxed in. They pass; if both are stuck it is a draw.
  if (legalActions(next).length === 0) {
    next.lastSkip = next.turn;
    next.turn = other(next.turn);
    if (legalActions(next).length === 0) {
      next.status = 'draw';
      next.drawReason = 'blocked';
      return next;
    }
  }

  const key = positionKey(next);
  next.positions[key] = (next.positions[key] ?? 0) + 1;
  if (next.positions[key] >= REPETITION_LIMIT) {
    next.status = 'draw';
    next.drawReason = 'repetition';
  }
  return next;
}

/** Rebuild the game without its last action. */
export function undo(game) {
  if (game.history.length === 0) return game;
  let g = createGame(gameOptions(game));
  for (const { type, from, to } of game.history.slice(0, -1)) {
    g = applyAction(g, { type, from, to });
  }
  return g;
}
