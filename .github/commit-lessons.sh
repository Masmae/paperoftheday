#!/usr/bin/env bash
# Commits and pushes what a lesson run wrote (lessons.yml): bash .github/commit-lessons.sh "<message>"
set -eu
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A data learn
if git diff --cached --quiet; then echo "nothing new"; exit 0; fi
git commit -q -m "$1"
for i in 1 2 3 4 5; do git pull --rebase -q origin main && git push -q && exit 0; sleep $((i * 4)); done
exit 1
