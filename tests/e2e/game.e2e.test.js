// Browser tests. By default they serve ./src on a loopback port; set BASE_URL to test a deployed site:
//   BASE_URL=https://nineholes.cheridesigns.co.za npm run test:e2e
// Add RESOLVE_IP=<public ip> if local DNS sends the hostname somewhere else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('../../src/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

let server; let browser; let baseUrl = process.env.BASE_URL;

before(async () => {
  if (!baseUrl) {
    server = createServer(async (req, res) => {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
      const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
      if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
      } catch { res.writeHead(404).end('not found'); }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${server.address().port}/`;
  }
  // RESOLVE_IP pins the site's hostname, for networks whose DNS points it at a private address.
  const args = process.env.RESOLVE_IP ? [`--host-resolver-rules=MAP ${new URL(baseUrl).hostname} ${process.env.RESOLVE_IP}`] : [];
  browser = await chromium.launch({ args });
});
after(async () => { await browser?.close(); server?.close(); });

async function freshPage(viewport = { width: 1280, height: 860 }, contextOptions = {}) {
  const context = await browser.newContext({ viewport, ...contextOptions });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(baseUrl);
  await page.waitForSelector('.cell');
  return { page, errors, context };
}
const cell = (page, i) => page.locator(`.cell[data-index="${i}"]`);
const status = (page) => page.locator('#status').innerText();
const state = (page) => page.evaluate(() => window.nineholes.game);

test('loads with no console errors and an empty board', async () => {
  const { page, errors, context } = await freshPage();
  assert.equal(await page.title(), 'Nine Holes');
  assert.equal(await page.locator('.cell').count(), 9);
  assert.equal(await page.locator('.cell .piece').count(), 0);
  assert.match(await status(page), /Red: drop a piece \(3 left\)/);
  // Fonts come from Google; ignore offline font failures but nothing else.
  assert.deepEqual(errors.filter((e) => !/fonts\.g/.test(e)), []);
  await context.close();
});

test('X is red and O is blue', async () => {
  const { page, context } = await freshPage();
  await cell(page, 0).click();
  await cell(page, 4).click();
  const colors = await page.evaluate(() => ({
    x: getComputedStyle(document.querySelector('.cell[data-index="0"] .x-stroke')).stroke,
    o: getComputedStyle(document.querySelector('.cell[data-index="4"] .o-stroke')).stroke,
  }));
  const rgb = (s) => s.match(/\d+/g).map(Number);
  const [xr, , xb] = rgb(colors.x); const [or, , ob] = rgb(colors.o);
  assert.ok(xr > xb + 100, `X should be red, got ${colors.x}`);
  assert.ok(ob > or + 100, `O should be blue, got ${colors.o}`);
  await context.close();
});

test('board border shows whose turn it is', async () => {
  const { page, context } = await freshPage();
  const ring = () => page.locator('#board').evaluate((el) => getComputedStyle(el, '::after').boxShadow);
  const rgb = (s) => s.match(/\d+/g).slice(0, 3).map(Number);
  await page.waitForTimeout(400); // let the colour transition settle
  let [r, , b] = rgb(await ring());
  assert.ok(r > b + 100, `red's turn: ring should be red, got ${await ring()}`);
  await cell(page, 0).click();
  assert.match(await page.locator('#board').getAttribute('class'), /turn-O/);
  await page.waitForTimeout(400);
  [r, , b] = rgb(await ring());
  assert.ok(b > r + 100, `blue's turn: ring should be blue, got ${await ring()}`);
  for (const i of [3, 1, 4, 2]) await cell(page, i).click(); // red wins the top row
  assert.doesNotMatch(await page.locator('#board').getAttribute('class'), /turn-/);
  await context.close();
});

test('full game: drop, move adjacent, win by column', async () => {
  const { page, context } = await freshPage();
  // X: 1 4 6  O: 0 2 5, then X slides 6 -> 7 to complete column 1-4-7.
  for (const i of [1, 0, 4, 2, 6, 5]) await cell(page, i).click();
  assert.match(await page.locator('#phase').innerText(), /move phase/i);
  assert.match(await status(page), /Red: pick a piece to move/);
  // Non-adjacent target is not offered.
  await cell(page, 6).click();
  assert.equal(await cell(page, 8).isDisabled(), true);
  assert.equal(await cell(page, 7).isDisabled(), false);
  await cell(page, 7).click();
  assert.match(await status(page), /Red wins!/);
  await page.locator('#dlg-result[open]').waitFor();
  assert.match(await page.locator('#result-title').innerText(), /Red wins!/);
  assert.equal(await page.locator('#score-X').innerText(), '1');
  await page.locator('#btn-again').click();
  const g = await state(page);
  assert.equal(g.history.length, 0);
  assert.equal(g.firstPlayer, 'O', 'starter alternates');
  await context.close();
});

test('undo takes back a move and a recorded win', async () => {
  const { page, context } = await freshPage();
  for (const i of [0, 3, 1, 4, 2]) await cell(page, i).click();
  assert.equal(await page.locator('#score-X').innerText(), '1');
  await page.locator('#dlg-result[open]').waitFor();
  await page.locator('#dlg-result [data-close]').click();
  await page.locator('#btn-undo').click();
  assert.equal(await page.locator('#score-X').innerText(), '0');
  assert.equal((await state(page)).status, 'playing');
  await context.close();
});

test('game, names and theme survive a reload', async () => {
  const { page, context } = await freshPage();
  await cell(page, 4).click();
  await page.locator('#name-X').fill('Chad');
  await page.locator('#btn-themes').click();
  await page.locator('.theme-card[data-theme="midnight"]').click();
  await page.locator('#dlg-themes [data-close]').click();
  await page.reload();
  await page.waitForSelector('.cell');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'midnight');
  assert.equal(await page.locator('#name-X').inputValue(), 'Chad');
  assert.equal(await cell(page, 4).locator('.x-stroke').count(), 2);
  assert.match(await status(page), /Blue: drop a piece/);
  await context.close();
});

test('every theme renders the board', async () => {
  const { page, context } = await freshPage();
  const ids = await page.locator('.theme-card').evaluateAll((els) => els.map((e) => e.dataset.theme));
  assert.ok(ids.length >= 5);
  for (const id of ids) {
    await page.evaluate((t) => document.querySelector(`.theme-card[data-theme="${t}"]`).click(), id);
    assert.equal(await page.locator('html').getAttribute('data-theme'), id);
    const box = await page.locator('#board').boundingBox();
    assert.ok(box.width > 200 && Math.abs(box.width - box.height) < 2);
  }
  await context.close();
});

test('anywhere rule lets a piece jump', async () => {
  const { page, context } = await freshPage();
  await page.locator('#btn-settings').click();
  await page.locator('input[name="moveRule"][value="anywhere"]').check();
  await page.locator('#settings-form button[type="submit"]').click();
  for (const i of [0, 1, 4, 5, 8, 6]) await cell(page, i).click();
  await cell(page, 0).click();
  assert.equal(await cell(page, 2).isDisabled(), false, 'non-adjacent hole is allowed');
  await context.close();
});

test('diagonals variant: off by default, wins when turned on', async () => {
  const { page, context } = await freshPage();
  const diagOpacity = () => page.locator('#diag-lines').evaluate((el) => Number(getComputedStyle(el).opacity));
  assert.equal(await diagOpacity(), 0, 'diagonal lines hidden by default');
  for (const i of [0, 1, 4, 2, 8]) await cell(page, i).click();
  assert.equal((await state(page)).status, 'playing', 'diagonal does not win by default');

  await page.locator('#btn-new').click();
  await page.locator('#btn-settings').click();
  await page.locator('input[name="diagonals"]').check();
  await page.locator('#settings-form button[type="submit"]').click();
  assert.match(await page.locator('#phase').innerText(), /diagonals win/i);
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#diag-lines')).opacity) > 0.5);
  const first = (await state(page)).turn;
  // First player takes the main diagonal while the other fills the top row's gaps.
  for (const i of [0, 1, 4, 2, 8]) await cell(page, i).click();
  const g = await state(page);
  assert.equal(g.winner, first);
  assert.deepEqual(g.winLine, [0, 4, 8]);
  assert.match(await page.locator('#win-line').getAttribute('d'), /^M\S+ \S+L/);
  await page.locator('#dlg-result[open]').waitFor();
  assert.match(await page.locator('#result-detail').innerText(), /diagonal/);
  await context.close();
});

async function centre(page, i) {
  const b = await cell(page, i).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function mouseDrag(page, from, to) {
  const a = await centre(page, from); const b = await centre(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

async function touchDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const a = await centre(page, from); const b = await centre(page, to);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  for (let k = 1; k <= 8; k++) {
    const p = { x: a.x + ((b.x - a.x) * k) / 8, y: a.y + ((b.y - a.y) * k) / 8 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('move phase: drag a piece with the mouse', async () => {
  const { page, context } = await freshPage();
  // X: 1 4 6  O: 0 2 5.
  for (const i of [1, 0, 4, 2, 6, 5]) await cell(page, i).click();
  // Dropping on a hole that is not a neighbour sends the piece back.
  await mouseDrag(page, 6, 8);
  let g = await state(page);
  assert.equal(g.history.length, 6);
  assert.equal(g.board[6], 'X');
  await page.locator('.drag-piece').waitFor({ state: 'detached', timeout: 2000 }); // slides home, then goes
  // Dropping on the piece's own hole leaves it selected, like a tap.
  const a = await centre(page, 6); const b = await centre(page, 7);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.move(a.x, a.y, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.locator('.cell.selected[data-index="6"]').count(), 1);
  assert.equal((await state(page)).history.length, 6);
  // A real drag onto a neighbour moves it and completes column 1-4-7.
  await mouseDrag(page, 6, 7);
  g = await state(page);
  assert.equal(g.board[7], 'X');
  assert.equal(g.board[6], null);
  assert.equal(g.status, 'won');
  await context.close();
});

test('move phase: drag a piece with a finger', async () => {
  const { page, context } = await freshPage({ width: 390, height: 780 }, { hasTouch: true, isMobile: true });
  for (const i of [1, 0, 4, 2, 6, 5]) await cell(page, i).tap();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await touchDrag(page, 6, 3);
  const g = await state(page);
  assert.equal(g.board[3], 'X');
  assert.equal(g.board[6], null);
  assert.equal(g.turn, 'O');
  assert.equal(await page.evaluate(() => window.scrollY), scrollBefore, 'dragging does not scroll the page');
  // Tapping still works after a drag. (Chrome drops a tap that lands within ms of a gesture ending.)
  await page.waitForTimeout(400);
  await cell(page, 5).tap();
  await cell(page, 8).tap();
  assert.equal((await state(page)).board[8], 'O');
  await context.close();
});

test('keyboard play works', async () => {
  const { page, context } = await freshPage();
  await cell(page, 4).focus();
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).board[4], 'X');
  // Focus moves to the nearest open hole (1, directly above); arrow right reaches 2.
  assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '1');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).board[2], 'O');
  await context.close();
});

test('fits a phone screen without horizontal scroll', async () => {
  const { page, context } = await freshPage({ width: 375, height: 740 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `page overflows by ${overflow}px`);
  const box = await page.locator('#board').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 375);
  await context.close();
});
