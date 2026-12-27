#!/bin/bash
# Runs every pack and puts it in feed/, where the installed app finds it once it is on main.   bash cards/feed.sh [bundle]
# "bundle" also puts all of them inside the app: only together with a new app version, or the released APK no longer equals its source.
set -e
cd "$(dirname "$0")/.."
ls cards/*/pack.json | xargs -P "$(nproc)" -I{} sh -c 'n=$(basename "$(dirname "{}")"); Rscript cards/run.R "cards/$n" "feed/$n.json"'   # a refused pack ends the script here
node cards/feed_index.js
if [ "$1" = bundle ]; then
  rm app/assets/packs/*.json; cp feed/*.json app/assets/packs/
  node -e 'const fs=require("fs"),p=JSON.parse(fs.readFileSync("feed/index.json")).packs;fs.writeFileSync("app/assets/packs/index.json",JSON.stringify({packs:p.map(x=>x.file)})+"\n")'
fi
