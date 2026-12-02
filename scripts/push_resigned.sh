#!/bin/bash
# Force-push the re-signed history to origin (GitHub) and the GitLab mirror.
# Token is read from .secrets — never echoed.
set -e
cd /home/z/my-project
TOK=$(cat .secrets/github_token)
OLD=$(git rev-parse main)
NEW=$(cat /tmp/new_head.txt)
echo "moving main: ${OLD:0:8} -> ${NEW:0:8}"
git update-ref refs/heads/main "$NEW" "$OLD"
echo "pushing to origin (GitHub)..."
git push -f "https://x-access-token:${TOK}@github.com/spotis11/Liner-Website-Port.git" main:main 2>&1 | grep -vE 'x-access-token|https://' || true
echo "origin push done"
# GitLab mirror: push only if it currently points at the OLD head (same history)
PORT_HEAD=$(git ls-remote https://seekfromohio:${TOK}@gitlab.com/seekfromohio/Liner-Website-Port.git main 2>/dev/null | awk '{print $1}')
echo "port mirror head: ${PORT_HEAD:0:8}"
if [ "$PORT_HEAD" = "$OLD" ]; then
  git push -f "https://seekfromohio:${TOK}@gitlab.com/seekfromohio/Liner-Website-Port.git" main:main 2>&1 | grep -vE 'seekfromohio|https://' || true
  echo "port mirror pushed"
else
  echo "port mirror differs (${PORT_HEAD:0:8}) — not pushed, check manually"
fi
