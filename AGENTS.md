# Agent instructions

Read `README.md` for what the project is, the rules of the game, the layout and the commands. This file only covers how to work on it.

## Ground rules

- Keep the site dependency-free and build-free: plain HTML, CSS and ES modules in `src/`, served as-is. Do not add a bundler, framework or runtime dependency without asking. Dev-only tools go in `devDependencies`.
- X is always red and O is always blue. A new theme may change the shade (`--x`, `--o`), never the hue.
- Game rules live only in `src/js/game.js`. It must stay pure (no DOM, no `window`, no storage) and must not mutate its inputs. `src/js/app.js` renders and handles input; it must not re-implement rules.
- By default wins are rows and columns only (`WIN_LINES`). Diagonal wins (`DIAGONAL_LINES`) apply only when the game's `diagonals` option is on, and never change movement. Moves default to orthogonal neighbours (`ADJACENT`).
- Every game option must go through `createGame()` and `gameOptions()` so undo and save/restore keep it.
- The page ships a strict Content-Security-Policy `<meta>` in `src/index.html`. No inline scripts, inline `<style>` blocks or `style="..."` attributes in markup. Setting styles from JS through `element.style` is fine. If you add an external origin, update the CSP in the same change.
- Insert user-supplied text (player names) with `textContent`, never `innerHTML`.
- Bump `STORAGE_KEY` in `app.js` if you change the saved-state shape in a way old data would break; `load()` must tolerate missing or malformed data.
- Any local server binds to `127.0.0.1`, never `0.0.0.0`.

## Adding a theme

1. Add an `html[data-theme="<id>"]` block in `src/css/styles.css` that sets every custom property the existing themes set.
2. Add an entry to `THEMES` in `src/js/app.js` (swatch colours and `meta` theme colour).
3. Add it to the `shots` list in `scripts/screenshots.mjs`, run it, and look at the result.

## Before committing

- `npm test` must pass. Add or update a unit test in `tests/unit/` for every rule change.
- For UI changes, `npm run test:e2e` must pass, and look at screenshots from `node scripts/screenshots.mjs <dir>` (write them under your scratch directory, not the repo).
- Commit small, focused changes often and push to `origin main`. Pushes go through Amazon Code Defender; if it blocks the push, tell the user rather than working around it.
- Keep `README.md` current when features, commands or deployment change. Keep this file limited to agent instructions; do not copy README content here.

## Deploying

- Deploy with `npm run deploy`, then verify with `npm run smoke` and `BASE_URL=https://nineholes.cheridesigns.co.za npm run test:e2e`. Report failures; do not call a deploy done until both pass.
- Deploy only committed code so `version.txt` names a real commit.
- `deploy.sh` adds `?v=<commit>` to the stylesheet, `app.js` and the `./game.js` import. If you rename or add a CSS/JS file, update those `sed` lines and the checks after them, or browsers will keep the old file. Never add `?v=` to files in `src/` by hand.
- The server hosts many other sites. Touch only `/home/cheridesigns-nineholes/`. Do not edit nginx vhosts, other sites, or CloudPanel settings without asking. Never delete `.well-known/` from the site root (Let's Encrypt renewals use it).
- The developer's LAN resolves `*.cheridesigns.co.za` to a private name. If DNS fails locally, pass `RESOLVE_IP` with the public IP (`dig +short nineholes.cheridesigns.co.za @1.1.1.1`) instead of changing DNS or `/etc/hosts`.
