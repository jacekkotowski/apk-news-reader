#!/bin/bash
# All tests on a PC: the cards (R), the logic (node), the Java files without Android, and the screens (headless Chromium).
cd "$(dirname "$0")/.."; F=0; O=out_test; rm -rf $O; mkdir -p $O
# R takes every core: it stands back for the browser, or the pages do not open in time on a busy machine.
nice -n 19 bash tests/cards_test.sh > $O/cards.log 2>&1 & A=$!
node tests/logic_test.js > $O/logic.log 2>&1 & B=$!
( javac -nowarn -encoding UTF-8 -d $O app/src/pl/codecards/Serve.java app/src/pl/codecards/Store.java app/src/pl/codecards/Token.java app/src/pl/codecards/Feed.java tests/StoreT.java && java -cp $O StoreT ) > $O/java.log 2>&1 & C=$!
node tests/ui_test.js > $O/ui.log 2>&1 & D=$!
for P in $A $B $C $D; do wait $P || F=1; done
grep -hv "^Picked up" $O/*.log; [ $F = 0 ] && echo "ALL PASSED" || echo "FAILED"; exit $F
