# Nine Holes

A web version of [Nine Holes](https://en.wikipedia.org/wiki/Nine_holes), the centuries-old alignment game, drawn as tic-tac-toe with red X's and blue O's. Two players share one screen.

Live at **https://nineholes.cheridesigns.co.za**

## How to play

1. **Drop.** Each player has three pieces. Players take turns dropping one piece into any empty hole.
2. **Move.** Once all six pieces are on the board, players take turns moving one of their own pieces to an empty neighbouring hole along a line (up, down, left or right).
3. **Win.** The first player to line up three pieces in a row or a column wins. Diagonals do not count, unless the **Diagonals win** variant is on. A win can come in either phase.

If a player has no legal move, their turn passes. If neither player can move, or the same position comes up three times, the game is a draw.

## Features

- Seven themes: Paper, Midnight Neon, Walnut, Chalkboard, Sakura, Arctic Glass and Sunset. X is red and O is blue in every theme.
- Settings: traditional adjacent moves or the "move anywhere" variant; a "diagonals win" variant (the board shows dashed diagonal lines, and they also count as three in a row; pieces still move only along the solid lines); who starts (alternate, loser starts, always X, always O); sound effects; move hints.
- Editable player names, a running score with draws, and undo (undoing a winning move takes the win back off the score).
- The game, scores, names, theme and settings are saved in the browser's `localStorage`, so a reload resumes the game.
- The board's border glows in the colour of the player whose turn it is (in each theme's own shade of red or blue).
- In the move phase, tap a piece and then a hole, or drag the piece there with a mouse, pen or finger. A piece dropped anywhere illegal slides back home.
- Keyboard play (Tab or arrow keys to move between holes, Enter or Space to act, Esc to cancel a selection), screen-reader labels, and reduced-motion support.
- Responsive layout for phones, tablets and desktops. Installable as a web app via the manifest.

## Project layout

```
src/                 The site, served as-is (no build step)
  index.html
  css/styles.css     Layout, animations and all themes
  js/game.js         Pure game rules (no DOM), shared by the UI and the tests
  js/app.js          Rendering, input, themes, settings, persistence, sound
tests/unit/          Rule tests (node:test)
tests/e2e/           Browser tests (Playwright + node:test)
scripts/deploy.sh    Publish src/ to the CloudPanel server
scripts/smoke.sh     HTTPS checks against the live site
scripts/screenshots.mjs  One screenshot per theme, for visual review
```

## Development

Requires Node.js 20 or later and Python 3 (for the local server).

```sh
npm install
npx playwright install chromium   # first time only
npm start                         # http://127.0.0.1:8080
npm test                          # rule tests
npm run test:e2e                  # browser tests against a local copy of src/
npm run test:all
node scripts/screenshots.mjs screenshots   # writes screenshots/<theme>.png and diagonal-win.png
```

To run the browser tests against the live site:

```sh
BASE_URL=https://nineholes.cheridesigns.co.za npm run test:e2e
```

## Deployment

The site is a CloudPanel **static site** (`nineholes.cheridesigns.co.za`, site user `cheridesigns-nineholes`) with a Let's Encrypt certificate managed by CloudPanel. Files live in `/home/cheridesigns-nineholes/htdocs/nineholes.cheridesigns.co.za/`.

```sh
npm run deploy   # runs unit tests, rsyncs src/ over SSH, writes version.txt
npm run smoke    # checks TLS, the HTTP->HTTPS redirect, every asset, the live version and versioned asset URLs
```

`deploy.sh` expects an SSH host alias `cloudpanel` whose user has passwordless `sudo`. Override with `DEPLOY_HOST`, `DEPLOY_DOMAIN` and `DEPLOY_SITE_USER`. Set `SKIP_TESTS=1` to skip the unit tests.

If your local network resolves the domain to a private address, pin the public IP for testing with `RESOLVE_IP=<ip>` on `smoke.sh` and `test:e2e`.

`https://nineholes.cheridesigns.co.za/version.txt` shows the commit that is live.

CloudPanel serves CSS and JS with a 10-year cache lifetime. `deploy.sh` therefore publishes a copy of `src/` in which `index.html` and `app.js` reference their assets as `?v=<commit>`, so every deploy reaches browsers immediately. The files in the repo stay unversioned.
