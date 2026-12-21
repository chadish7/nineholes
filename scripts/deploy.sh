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

echo "Deploying src/ to ${HOST}:${DEST}"
# Plain flags only: macOS ships openrsync, which lacks --chmod/--chown.
rsync -rlcv --delete --exclude '.DS_Store' --exclude '.well-known' --rsync-path="sudo rsync" src/ "${HOST}:${DEST}"
ssh "$HOST" "sudo chown -R '${SITE_USER}:${SITE_USER}' '${DEST}' && sudo find '${DEST}' -type d -exec chmod 775 {} + && sudo find '${DEST}' -type f -exec chmod 664 {} +"

# Record what is live, for debugging.
REV="$(git rev-parse --short HEAD)$(git diff --quiet -- src || echo -dirty)"
ssh "$HOST" "printf '%s\n' '$REV' | sudo -u '$SITE_USER' tee '${DEST}version.txt' >/dev/null"
echo "Deployed ${REV}. Run ./scripts/smoke.sh to verify."
