#!/bin/bash
# GIT_ASKPASS helper: answers credential prompts without leaking the token
# into argv or git's console output.
case "$1" in
  *Username*) echo "spotis11" ;;
  *) cat /home/z/my-project/.secrets/github_token ;;
esac
