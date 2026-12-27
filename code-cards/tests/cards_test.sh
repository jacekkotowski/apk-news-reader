#!/bin/bash
# The packs in feed/ (what the installed app downloads) must be exactly what running the cards gives now, and every bad card must be refused for its reason.
cd "$(dirname "$0")/.."; T=$(mktemp -d); F=0; K=0; G=0
# Everything that needs R runs side by side, as many at once as there are cores (more, and the browser that draws the charts does not answer in time),
# each with its own log; the results are looked at when all have ended.
r() { local n=$1; shift; Rscript cards/run.R "$@" > "$T/$n.log" 2>&1; echo $? > "$T/$n.exit"; }; q() { while [ "$(jobs -rp | wc -l)" -ge "$(nproc)" ]; do wait -n; done; r "$@" & }; ran() { [ "$(cat "$T/$1.exit")" = 0 ]; }
for d in cards/*/; do n=$(basename "$d"); q "pack-$n" "$d" "$T/$n.json"; done
for d in tests/bad/*/; do n=$(basename "$d"); q "bad-$n" "$d" "$T/bad-$n.json"; done
node tests/bad_write.js "$T/goals"; q goals "$T/goals" "$T/goals.json"
# "keep": a good card beside a refused one is still written, and only it.
mkdir "$T/mix"; cp cards/tidyverse-1/pack.json cards/tidyverse-1/tv-001.json "$T/mix/"; sed 's/"tv-004"/"tv-002"/; s/"answer": "[^"]*"/"answer": "nothing_here"/' cards/tidyverse-1/tv-004.json > "$T/mix/tv-002.json"
# plotly and leaflet measure their texts in a browser, and a package may draw with a theme of its own (naniar): another machine with other fonts has to give the same pictures.
mkdir "$T/fonts"; cp "$(Rscript -e 'cat(dirname(dirname(R.home())))')/fonts/Inconsolata-Regular.ttf" "$T/fonts/"; echo "<fontconfig><dir>$T/fonts</dir><cachedir>$T/fonts</cachedir></fontconfig>" > "$T/fonts.conf"
FONTCONFIG_FILE="$T/fonts.conf" q fonts cards/plotly-2 "$T/fonts.json"; FONTCONFIG_FILE="$T/fonts.conf" q maps cards/leaflet-2 "$T/maps.json"; FONTCONFIG_FILE="$T/fonts.conf" q gaps cards/naniar "$T/gaps.json"
q mix "$T/mix" "$T/mix.json"; q keep "$T/mix" "$T/keep.json" keep
# DAX: a measure that was changed has no result yet, and a result that no card asks for any more has to go; what stays keeps every digit that Power BI wrote.
mkdir "$T/new" "$T/old"; cp cards/dax-1/*.json "$T/new/"; sed -i 's/Sold = SUM/Sold = MAX/' "$T/new/dax-001.json"; cp cards/dax-1/{pack,results,dax-006}.json "$T/old/"
q new "$T/new" "$T/new.json"; q old "$T/old" "$T/old.json"
# Power Query keeps its results in the same way.
mkdir "$T/newm"; cp cards/pq-1/*.json "$T/newm/"; sed -i 's/\[city\] <> \\"Rome\\"/[city] <> \\"Bari\\"/' "$T/newm/pq-001.json"; q newm "$T/newm" "$T/newm.json"; wait
for d in cards/*/; do n=$(basename "$d"); cat "$T/pack-$n.log"; ran "pack-$n" || F=1
  cmp "$T/$n.json" "feed/$n.json" || { echo "$n: the pack in feed/ is not what the code gives; run: bash cards/feed.sh"; F=1; }
done
node cards/feed_index.js check || F=1
cmp "$T/fonts.json" feed/plotly-2.json && cmp "$T/maps.json" feed/leaflet-2.json && cmp "$T/gaps.json" feed/naniar.json && echo "plotly, leaflet and naniar: the same pictures with other fonts on the machine" || F=1
[ ! -e Rplots.pdf ] || { echo "a card has left Rplots.pdf behind"; F=1; }
for d in tests/bad/*/; do n=$(basename "$d")
  if ran "bad-$n"; then echo "$d was accepted"; F=1
  elif ! grep -qF "$(cat "$d/reason.txt")" "$T/bad-$n.log"; then echo "$d was refused for another reason:"; cat "$T/bad-$n.log"; F=1; else K=$((K+1)); fi
done
ran goals && { echo "bad goals were accepted"; F=1; }
while IFS= read -r l; do if grep -qF -- "$l" "$T/goals.log"; then G=$((G+1)); else echo "not refused: $l"; F=1; fi; done < "$T/goals/reasons"
if ran mix || [ -e "$T/mix.json" ]; then echo "without keep a mixed folder was accepted"; F=1; fi
ran keep && grep -q '  tv-002: ' "$T/keep.log" && [ "$(grep -o '"id": "tv-[0-9]*"' "$T/keep.json")" = '"id": "tv-001"' ] && echo "keep: the good card stayed, the bad one went" || { echo "keep failed"; cat "$T/keep.log"; F=1; }
ran new || ! grep -q 'queries have no result yet' "$T/new.log" && { echo "a measure without its result was accepted"; cat "$T/new.log"; F=1; }
ran newm || ! grep -q 'a query has no result yet' "$T/newm.log" && { echo "a Power Query card without its result was accepted"; cat "$T/newm.log"; F=1; }
ran old || ! grep -q 'results are used by no card any more' "$T/old.log" && { echo "results without a card were accepted"; cat "$T/old.log"; F=1; }
grep -q '0\.66666666666666663' "$T/old/results.json" && ! grep '^{"model":' "$T/old/results.json" | sed 's/,$//' | grep -vxFf <(sed 's/,$//' cards/dax-1/results.json) || { echo "a result of Power BI was written in another way"; F=1; }
echo "bad cards refused: $K, bad goals refused: $G"; rm -rf "$T"; exit $F
