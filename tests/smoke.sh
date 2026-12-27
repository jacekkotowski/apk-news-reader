#!/bin/bash
# In the emulator, the reader with its network: the sources are loaded, a text among the cards opens, the full article is read and kept, the note is written, the
# tabs open, a swipe keeps, and a link shared from another app lands in the Stash. The learning cards have a test of their own, tests/smoke_cards.sh.
cd "$(dirname "$0")/.."; . tests/emulator.sh
adb install -r StashReader.apk || exit 1
adb logcat -c; start; sleep 25; shot feed
# The first text in the Feed: the line above its title says how old it is or how long. Cards have no such line.
text() { local k y; for k in 1 2 3 4 5 6; do dump; y=$(where '[0-9]+ (min|h|d) ago|[0-9]+ min'); y=${y#* }; if [ -n "$y" ] && [ "$y" -gt $((H*18/100)) ] && [ "$y" -lt $((H*65/100)) ]; then echo $((y+H*4/100)); return; fi; adb shell input swipe $((W/3)) $((H*7/10)) $((W/3)) $((H*4/10)) 1200; sleep 2; done; }
Y=$(text); if [ -n "$Y" ]; then echo "a text is at $Y of $H"; else echo "NO TEXT in the Feed"; screen; F=1; Y=$((H*4/10)); fi
adb shell input tap $((W/2)) $Y; sleep 2; shot open
# Its buttons are at the top of the opened text. A source that gives the whole text has no "Read full article".
dump; if [ -n "$(where 'Read full article')" ]; then tap 'Read full article'; sleep 20; fi; shot reader
tap 'Keep'; sleep 4; shot kept
# The kept note is written to the notes folder by itself.
tap 'Stash'; shot stash; NOTES=$(adb shell 'ls "/sdcard/Documents/Stash Reader/"' 2>&1 | tr -d '\r'); echo "Notes folder: $NOTES"; echo "$NOTES" | grep -q '\.md$' || { echo "No .md note in Documents/Stash Reader"; F=1; }
tap 'Topics'; shot topics; tap 'Sources'; sleep 2; shot sources; down; shot sources2; down; shot sources3
# Swipe the first thing in the Feed to the right. The Undo bar stays for 4 seconds, so look at once.
tap 'Feed'; sleep 2; adb shell input swipe $((W*12/100)) $((H*40/100)) $((W*88/100)) $((H*40/100)) 250; dump; if [ -n "$(where 'Undo')" ]; then echo "Swipe: the Undo bar is shown"; else echo "Swipe: the Undo bar was not seen"; fi; shot swipe; sleep 6
adb shell 'am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.SUBJECT "Smoke share test" --es android.intent.extra.TEXT "https://www.tidyverse.org/blog/" -n pl.stashreader/.MainActivity' 2>&1 | head -5
sleep 6; shot share
[ -n "$(adb shell pidof $P | tr -d '\r')" ] || { echo "The app process is gone"; F=1; }
ended
