import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, applyAction, legalActions, phase, targetsFrom, undo, findWinLine, positionKey,
} from '../../src/js/game.js';

const play = (game, actions) => actions.reduce((g, a) => applyAction(g, a), game);
const drop = (to) => ({ type: 'drop', to });
const move = (from, to) => ({ type: 'move', from, to });

test('new game starts empty in the drop phase with X to play', () => {
  const g = createGame();
  assert.deepEqual(g.board, Array(9).fill(null));
  assert.equal(g.turn, 'X');
  assert.equal(phase(g), 'drop');
  assert.equal(legalActions(g).length, 9);
});

test('first player can be O', () => {
  assert.equal(createGame({ firstPlayer: 'O' }).turn, 'O');
});

test('rejects bad options', () => {
  assert.throws(() => createGame({ firstPlayer: 'Z' }));
  assert.throws(() => createGame({ moveRule: 'teleport' }));
});

test('drops alternate turns and cannot land on an occupied hole', () => {
  let g = applyAction(createGame(), drop(4));
  assert.equal(g.board[4], 'X');
  assert.equal(g.turn, 'O');
  assert.throws(() => applyAction(g, drop(4)), /illegal/);
});

test('cannot move during the drop phase', () => {
  const g = applyAction(createGame(), drop(0));
  assert.throws(() => applyAction(g, move(0, 1)), /illegal/);
});

test('a row wins during the drop phase', () => {
  const g = play(createGame(), [drop(0), drop(3), drop(1), drop(4), drop(2)]);
  assert.equal(g.status, 'won');
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winLine, [0, 1, 2]);
  assert.throws(() => applyAction(g, drop(8)), /over/);
});

test('a column wins', () => {
  const g = play(createGame(), [drop(1), drop(0), drop(4), drop(2), drop(7)]);
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winLine, [1, 4, 7]);
});

test('diagonals do not win', () => {
  const g = play(createGame(), [drop(0), drop(1), drop(4), drop(2), drop(8)]);
  assert.equal(g.status, 'playing');
  assert.equal(findWinLine(g.board, 'X'), null);
});

test('diagonal variant: a diagonal wins during the drop phase', () => {
  const g = play(createGame({ diagonals: true }), [drop(0), drop(1), drop(4), drop(2), drop(8)]);
  assert.equal(g.status, 'won');
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winLine, [0, 4, 8]);
});

test('diagonal variant: the anti-diagonal wins too', () => {
  const g = play(createGame({ diagonals: true }), [drop(2), drop(0), drop(4), drop(1), drop(6)]);
  assert.deepEqual(g.winLine, [2, 4, 6]);
});

test('diagonal variant: a move can complete a diagonal', () => {
  // X: 0 4 7  O: 1 3 5. Empty: 2 6 8. X slides 7 -> 8 to make 0 4 8.
  const g0 = play(createGame({ diagonals: true }), [drop(0), drop(1), drop(4), drop(3), drop(7), drop(5)]);
  assert.equal(g0.status, 'playing');
  const g = applyAction(g0, move(7, 8));
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winLine, [0, 4, 8]);
});

test('diagonal variant keeps orthogonal movement and survives undo', () => {
  const g = play(createGame({ diagonals: true }), [drop(0), drop(1), drop(4), drop(5), drop(3), drop(7)]);
  assert.deepEqual(targetsFrom(g, 4).sort(), [], 'centre has no empty orthogonal neighbour');
  assert.equal(undo(g).diagonals, true);
});

test('rejects a non-boolean diagonals option', () => {
  assert.throws(() => createGame({ diagonals: 'yes' }));
});

test('after six drops the game enters the move phase', () => {
  // X: 0 4 8 (diagonal, not a win)  O: 1 5 6
  const g = play(createGame(), [drop(0), drop(1), drop(4), drop(5), drop(8), drop(6)]);
  assert.equal(g.status, 'playing');
  assert.equal(phase(g), 'move');
  assert.ok(legalActions(g).every((a) => a.type === 'move'));
});

test('adjacent rule allows only orthogonal neighbours', () => {
  const g = play(createGame(), [drop(0), drop(1), drop(4), drop(5), drop(8), drop(6)]);
  // Empty: 2 3 7. X at 0 -> 3; X at 4 -> 3, 7; X at 8 -> 7.
  assert.deepEqual(targetsFrom(g, 0), [3]);
  assert.deepEqual(targetsFrom(g, 4), [3, 7]);
  assert.deepEqual(targetsFrom(g, 8), [7]);
  assert.deepEqual(targetsFrom(g, 1), [], 'cannot move the opponent piece');
  assert.throws(() => applyAction(g, move(0, 2)), /illegal/);
});

test('anywhere rule allows any empty hole', () => {
  const g = play(createGame({ moveRule: 'anywhere' }), [drop(0), drop(1), drop(4), drop(5), drop(8), drop(6)]);
  assert.deepEqual(targetsFrom(g, 0), [2, 3, 7]);
});

test('moving into a column wins', () => {
  // X: 1 4 6  O: 0 2 5. Empty: 3 7 8. X moves 6 -> 7 to make 1 4 7.
  const g0 = play(createGame(), [drop(1), drop(0), drop(4), drop(2), drop(6), drop(5)]);
  assert.equal(phase(g0), 'move');
  const g = applyAction(g0, move(6, 7));
  assert.equal(g.winner, 'X');
  assert.deepEqual(g.winLine, [1, 4, 7]);
  assert.equal(g.board[6], null);
});

test('applyAction does not mutate its input', () => {
  const g = createGame();
  applyAction(g, drop(0));
  assert.deepEqual(g.board, Array(9).fill(null));
  assert.equal(g.history.length, 0);
});

test('undo restores the previous position', () => {
  const g1 = play(createGame(), [drop(0), drop(4)]);
  const g2 = undo(g1);
  assert.deepEqual(g2.board, [ 'X', null, null, null, null, null, null, null, null ]);
  assert.equal(g2.turn, 'O');
  assert.equal(undo(createGame()).history.length, 0);
});

test('undo can reopen a finished game', () => {
  const won = play(createGame(), [drop(0), drop(3), drop(1), drop(4), drop(2)]);
  const back = undo(won);
  assert.equal(back.status, 'playing');
  assert.equal(back.turn, 'X');
});

test('a boxed-in player passes their turn', () => {
  // X: 0 1 3   O: 2 4 6. Empty: 5 7 8.
  // X neighbours: 0->(1,3) 1->(0,2,4) 3->(0,4,6): no empty neighbour, so X is stuck.
  // Sequence with O to make the last drop so X is next.
  const g = play(createGame(), [drop(0), drop(2), drop(1), drop(4), drop(3), drop(6)]);
  assert.equal(g.status, 'playing');
  assert.equal(g.lastSkip, 'X');
  assert.equal(g.turn, 'O');
});

test('threefold repetition is a draw', () => {
  // X: 0 4 8  O: 1 5 6. Empty: 2 3 7. Shuffle pieces back and forth.
  let g = play(createGame(), [drop(0), drop(1), drop(4), drop(5), drop(8), drop(6)]);
  const start = positionKey(g);
  const cycle = [move(8, 7), move(6, 3), move(7, 8), move(3, 6)];
  g = play(g, cycle);
  assert.equal(positionKey(g), start);
  assert.equal(g.status, 'playing');
  g = play(g, cycle);
  assert.equal(g.status, 'draw');
  assert.equal(g.drawReason, 'repetition');
});
