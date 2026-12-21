// Capture a mid-game screenshot in every theme, for visual review.
// Usage: node scripts/screenshots.mjs <outDir> [baseUrl]
// Without baseUrl it serves ./src on a loopback port.
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [outDir = 'screenshots', given] = process.argv.slice(2);
const ROOT = fileURLToPath(new URL('../src/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

let server; let url = given;
if (!url) {
  server = createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname);
    const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    try { res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
const shots = [
  ['paper', 1280, 820], ['midnight', 1280, 820], ['walnut', 1280, 820], ['chalk', 390, 800],
  ['sakura', 390, 800], ['arctic', 1280, 820], ['sunset', 1280, 820],
];
for (const [theme, width, height] of shots) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url);
  await page.evaluate((t) => document.querySelector(`.theme-card[data-theme="${t}"]`).click(), theme);
  for (const i of [1, 0, 4, 2, 6, 5]) await page.click(`.cell[data-index="${i}"]`);
  await page.click('.cell[data-index="6"]'); // select a piece to show move targets
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(outDir, `${theme}.png`) });
  await page.close();
}
// A diagonal win, to check the angled win line.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  await page.goto(url);
  await page.evaluate(() => document.querySelector('.theme-card[data-theme="midnight"]').click());
  await page.click('#btn-settings');
  await page.check('input[name="diagonals"]');
  await page.click('#settings-form button[type="submit"]');
  for (const i of [2, 0, 4, 1, 6]) await page.click(`.cell[data-index="${i}"]`);
  await page.waitForTimeout(800); // before the result dialog opens
  await page.screenshot({ path: join(outDir, 'diagonal-win.png') });
  await page.close();
}
await browser.close();
server?.close();
console.log(`saved ${shots.length + 1} screenshots to ${outDir}`);
