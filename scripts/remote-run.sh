#!/usr/bin/env bash
# shellcheck disable=SC2029 # local values expand into the remote commands on purpose
# Run a command from web/ on another machine against this worktree's exact state.
# Long runs (Solution Playthroughs, Hatari probes, the full check) go to almere,
# not this machine.
#
#   scripts/remote-run.sh [--host H] [--port P] [--pull] -- <command run in web/>
#
#   scripts/remote-run.sh -- bun run check
#   scripts/remote-run.sh --pull -- bun run test:playthrough --project damocles playthrough/damocles/book.playthrough.ts
#
# --host  the ssh host; defaults to $PLAYTHROUGH_HOST, then almere.
# --port  the PORT the command sees; defaults to a free port in 5200..5299 on the host.
# --pull  afterwards, copy the host's web/playthrough-results/ledger/ back here.
#
# The host keeps one worktree per branch, ~/work/odgn/mercenary-<branch>, made from its
# main checkout ~/work/odgn/mercenary. Each run pushes HEAD to that checkout as
# refs/remote-run/<branch>, resets the worktree to it, then applies this worktree's
# uncommitted tracked changes and copies its untracked files. Ignored files on the host
# (node_modules, results) survive. The host's Restricted Material is a partial copy, so
# the run sets SKIP_RESTRICTED_CITATIONS=1; check citations here with
# `bun tools/check-restricted-citations.ts`.
set -euo pipefail

host=${PLAYTHROUGH_HOST:-almere}
port=
pull=0
while [ $# -gt 0 ]; do
  case $1 in
    --host) host=$2; shift 2 ;;
    --port) port=$2; shift 2 ;;
    --pull) pull=1; shift ;;
    --) shift; break ;;
    -h|--help) sed -n '3,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "remote-run: unknown option $1 (the command goes after --)" >&2; exit 2 ;;
  esac
done
[ $# -gt 0 ] || { echo "remote-run: give the command after --" >&2; exit 2; }

top=$(git rev-parse --show-toplevel)
cd "$top"
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = HEAD ] && branch=detached-$(git rev-parse --short HEAD)
slug=$(printf '%s' "$branch" | tr -c 'A-Za-z0-9._-' '-')
main='work/odgn/mercenary'
tree="work/odgn/mercenary-$slug"
ref="refs/remote-run/$slug"

say() { echo "remote-run: $*" >&2; }

say "pushing $(git rev-parse --short HEAD) to $host:$main as $ref"
git push -q --force "$host:$main" "HEAD:$ref"

say "syncing $host:~/$tree"
ssh "$host" "zsh -lc 'set -e
  cd ~/$main
  [ -d ~/$tree ] || git worktree add -q --detach ~/$tree $ref
  cd ~/$tree
  git checkout -q --detach -f $ref
  git reset -q --hard
  git clean -qfd'"

# Uncommitted tracked changes (staged or not), then untracked files.
git diff --binary HEAD | ssh "$host" "cd ~/$tree && git apply --allow-empty --whitespace=nowarn"
untracked=$(git ls-files --others --exclude-standard)
if [ -n "$untracked" ]; then
  printf '%s\n' "$untracked" | tar -cf - -T - | ssh "$host" "cd ~/$tree && tar -xf -"
fi

quoted=$(printf '%q ' "$@")
status=0
ssh "$host" "zsh -lc 'export PATH=/opt/homebrew/bin:\$PATH SKIP_RESTRICTED_CITATIONS=1
  cd ~/$tree
  [ -d web/node_modules ] || scripts/worktree-setup.sh
  port=$port
  if [ -z \"\$port\" ]; then
    for p in {5200..5299}; do lsof -iTCP:\$p -sTCP:LISTEN >/dev/null 2>&1 || { port=\$p; break; }; done
  fi
  echo \"remote-run: \$(hostname -s):~/$tree/web PORT=\$port\" >&2
  cd web && PORT=\$port exec $quoted'" || status=$?

if [ "$pull" = 1 ]; then
  say "pulling playthrough-results/ledger/"
  mkdir -p web/playthrough-results/ledger
  rsync -a "$host:$tree/web/playthrough-results/ledger/" web/playthrough-results/ledger/ || say "no ledger to pull"
fi
exit "$status"
