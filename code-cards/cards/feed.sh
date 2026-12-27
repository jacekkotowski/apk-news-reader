#!/bin/bash
# Runs every pack and puts it in feed/, where the installed app finds it once it is on main.   bash cards/feed.sh
# The app has the packs of the day it was built inside (build.sh copies feed/), so it also works without a connection.
set -e
cd "$(dirname "$0")/.."
ls cards/*/pack.json | xargs -P "$(nproc)" -I{} sh -c 'n=$(basename "$(dirname "{}")"); Rscript cards/run.R "cards/$n" "feed/$n.json"'   # a refused pack ends the script here
node cards/feed_index.js
