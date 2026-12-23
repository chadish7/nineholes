#!/usr/bin/env bash
# Publish ./src to the CloudPanel static site.
# Needs an SSH host alias with passwordless sudo (default: cloudpanel).
set -euo pipefail

HOST="${DEPLOY_HOST:-cloudpanel}"
DOMAIN="${DEPLOY_DOMAIN:-nineholes.cheridesigns.co.za}"
SITE_USER="${DEPLOY_SITE_USER:-cheridesigns-nineholes}"
DEST="/home/${SITE_USER}/htdocs/${DOMAIN}/"

cd "$(dirname "$0")/.."

if [[ "${SKIP_TESTS:-0}" != "1" ]]; then
  npm test
fi

REV="$(git rev-parse --short HEAD)$(git diff --quiet -- src || echo -dirty)"

# CloudPanel serves CSS/JS with a 10-year max-age, so browsers never refetch them.
# Stage a copy of src/ whose asset URLs carry ?v=<rev>; each deploy then gets fresh URLs.
# index.html itself has no max-age, so browsers revalidate it and pick up the new URLs.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -R src/. "$STAGE/"  # src/. copies the contents on both GNU and BSD cp
sed -i.bak \
  -e "s#href=\"css/styles.css\"#href=\"css/styles.css?v=${REV}\"#" \
  -e "s#src=\"js/app.js\"#src=\"js/app.js?v=${REV}\"#" \
  "$STAGE/index.html"
sed -i.bak -e "s#from './game.js'#from './game.js?v=${REV}'#" "$STAGE/js/app.js"
rm -f "$STAGE"/*.bak "$STAGE"/js/*.bak
for want in "css/styles.css?v=${REV}" "js/app.js?v=${REV}"; do
  grep -qF "$want" "$STAGE/index.html" || { echo "cache-busting failed: $want not in index.html" >&2; exit 1; }
done
grep -qF "./game.js?v=${REV}" "$STAGE/js/app.js" || { echo "cache-busting failed in app.js" >&2; exit 1; }
printf '%s\n' "$REV" > "$STAGE/version.txt"

echo "Deploying ${REV} to ${HOST}:${DEST}"
# Plain flags only: macOS ships openrsync, which lacks --chmod/--chown.
rsync -rlcv --delete --exclude '.DS_Store' --exclude '.well-known' --rsync-path="sudo rsync" "$STAGE/" "${HOST}:${DEST}"
ssh "$HOST" "sudo chown -R '${SITE_USER}:${SITE_USER}' '${DEST}' && sudo find '${DEST}' -type d -exec chmod 775 {} + && sudo find '${DEST}' -type f -exec chmod 664 {} +"
echo "Deployed ${REV}. Run ./scripts/smoke.sh to verify."
