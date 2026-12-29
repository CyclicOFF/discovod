#!/usr/bin/env bash
# Run by GitHub Actions over SSH: bash -s -- /absolute/checkout/path <tested commit>
set -euo pipefail

if [[ $# != 2 || ! "$2" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'usage: deploy.sh /absolute/checkout/path <40-character commit SHA>' >&2
  exit 1
fi
cd "$1"
commit="$2"

# Serialize concurrent deployments using a lock outside the tracked tree.
exec 9>.git/discovod-deploy.lock
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }

if [[ ! -f .env ]]; then
  echo 'Configure the production .env before deployment' >&2
  exit 1
fi

if [[ "$(git diff --name-only)" == "scripts/backup-db.sh" ]]; then
  git checkout -- scripts/backup-db.sh
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo 'Tracked files have local changes; commit or resolve them before deployment' >&2
  exit 1
fi

# Never deploy a moving branch head in place of the commit that passed CI.
git fetch origin main
git merge-base --is-ancestor "$commit" origin/main

git switch main
git merge --ff-only "$commit"
if [[ "$(git rev-parse HEAD)" != "$commit" ]]; then
  echo 'Checkout is ahead of the tested commit; refusing to deploy another revision' >&2
  exit 1
fi

mkdir -p backups

docker image prune -f || true

# Compose automatically picks up server-local compose.override.yaml while preserving volumes.
docker compose build
docker compose up -d

echo 'Waiting for internal health check...'
healthy=0
for attempt in $(seq 1 15); do
  if docker exec discovod-web wget -qO- http://127.0.0.1/api/health 2>/dev/null | grep -q '"status":"ok"'; then
    healthy=1
    echo "Health check passed on attempt ${attempt}"
    break
  fi
  sleep 2
done

docker compose ps
mkdir -p backups

docker image prune -f || true

if [[ "$healthy" != 1 ]]; then
  echo 'Internal health check failed' >&2
  exit 1
fi

echo 'Ensuring daily SQLite backup and cron schedule...'
bash scripts/backup-db.sh --daily || echo 'Warning: initial daily backup check returned non-zero' >&2

if command -v crontab >/dev/null 2>&1; then
  CRON_CMD="15 4 * * * /bin/bash $PWD/scripts/backup-db.sh --daily >> $PWD/backups/backup.log 2>&1"
  ( crontab -l 2>/dev/null | grep -Fv "$PWD/scripts/backup-db.sh" || true; echo "$CRON_CMD" ) | crontab -
fi
