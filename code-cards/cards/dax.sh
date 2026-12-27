#!/bin/bash
# Fetches what Power BI gave for the DAX cards. A new or changed card adds its queries to results.json (cards/run.R says so). Commit and push that,
# then run this: it waits for GitHub's Windows machine (.github/workflows/dax.yml, about 5 minutes) and writes the results.json files from its log.
# For the Power Query cards the same: bash cards/dax.sh m (.github/workflows/m.yml, about 1 minute).
# After it: bash cards/feed.sh, and push again; the same machine then finds nothing new and is green.
cd "$(dirname "$0")/.."; R="repos/$(git remote get-url origin | sed 's#.*github\.com[:/]##; s#\.git$##')"; SHA=$(git rev-parse HEAD); W=${1:-dax}
for i in $(seq 90); do
  read -r ID STATE END <<< "$(gh api "$R/actions/runs?head_sha=$SHA" --jq '[.workflow_runs[] | select(.name == "'"$W"'")][0] | "\(.id) \(.status) \(.conclusion)"')"
  [ "$STATE" = completed ] && break; sleep 10
done
[ "$STATE" = completed ] || { echo "No finished run for ${SHA:0:7}. Is it pushed, and does it change a card of that language?"; exit 1; }
JOB=$(gh api "$R/actions/runs/$ID/jobs" --jq '.jobs[0].id'); LOG=$(gh api "$R/actions/jobs/$JOB/logs" | sed 's/^[^ ]* //; s/\r$//')
grep -E '^(DIFFERENT|  (was|is ) |\[ *[0-9]+ s\])' <<< "$LOG" | cut -c1-300; echo "$W: $END"
awk '/^FILE /{f = $2; gsub(/\\/, "/", f); sub(/^\.\//, "", f); b = ""} /^DATA /{b = b $2} /^END$/{print f, b}' <<< "$LOG" | while read -r f b; do
  [[ $f =~ ^cards/(dax|pq)-[a-z0-9-]+/results\.json$ ]] && base64 -d <<< "$b" > "$f" && echo "written: $f"
done
