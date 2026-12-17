#!/usr/bin/env bash
# Save the work in progress to the branch "next" every ten minutes, so that nothing is lost when
# an agent is cut off by a usage limit or the cloud machine is reclaimed. It commits whatever is
# in the working tree (half-finished files included: "next" is a work branch) and pushes.
# It also copies the literature results that are safe to publish (own-words summaries, the
# Crossref check) from a scratch folder into data/lit/work/.
#
#   nohup bash tools/handover/autosave.sh /path/to/scratch/lit > /tmp/autosave.log 2>&1 &
#   echo $! > /tmp/autosave.pid          stop it with:  kill "$(cat /tmp/autosave.pid)"
cd "$(dirname "$0")/../.." || exit 1
LIT="${1:-}"
while true; do
  if [ "$(git branch --show-current)" = "next" ]; then
    if [ -n "$LIT" ] && [ -d "$LIT" ]; then
      mkdir -p data/lit/work
      cp -u "$LIT"/batch-*.out.json "$LIT"/crossref.json data/lit/work/ 2>/dev/null
    fi
    if [ -n "$(git status --porcelain)" ]; then
      git add -A &&
      git -c user.name="Alaa Bayazeed" -c user.email="79196565+AlaaPh@users.noreply.github.com" \
        commit -q -m "Autosave: work in progress on the print lab, the engine and the library" &&
      git push -q origin next 2>/dev/null && date -u '+%H:%M UTC saved'
    fi
  fi
  sleep 600
done
