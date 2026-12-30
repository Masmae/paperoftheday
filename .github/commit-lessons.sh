#!/usr/bin/env bash
# Commits and pushes what a lesson run wrote (lessons.yml): bash .github/commit-lessons.sh "<message>"
# Other lessons may still be being written here, so this checkout is never touched: the files that
# changed since the run began ($RUNNER_TEMP/started) are copied onto the newest main in a second one.
set -eu
pub="$RUNNER_TEMP/publish"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
[ -d "$pub" ] || git worktree add -q --detach "$pub"
for i in 1 2 3 4 5; do
  git -C "$pub" fetch -q origin main
  git -C "$pub" checkout -q --force --detach FETCH_HEAD
  find data learn -type f -newer "$RUNNER_TEMP/started" -print0 | rsync -a --from0 --files-from=- ./ "$pub/"
  git -C "$pub" add -A data learn
  if git -C "$pub" diff --cached --quiet; then echo "nothing new"; exit 0; fi
  git -C "$pub" commit -q -m "$1"
  git -C "$pub" push -q origin HEAD:main && exit 0
  sleep $((i * 4))
done
exit 1
