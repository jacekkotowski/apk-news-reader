#!/bin/bash
# All tests of the cards on a PC: the cards themselves (R), the logic (node) and the screens (headless Chromium). The Java files are tested with the reader, in tests/run.sh.
cd "$(dirname "$0")/.."; F=0; O=out_test; rm -rf $O; mkdir -p $O
# R takes every core: it stands back for the browser, or the pages do not open in time on a busy machine.
nice -n 19 bash tests/cards_test.sh > $O/cards.log 2>&1 & A=$!
node tests/logic_test.js > $O/logic.log 2>&1 & B=$!
node tests/ui_test.js > $O/ui.log 2>&1 & C=$!
for P in $A $B $C; do wait $P || F=1; done
cat $O/*.log; [ $F = 0 ] && echo "ALL PASSED" || echo "FAILED"; exit $F
