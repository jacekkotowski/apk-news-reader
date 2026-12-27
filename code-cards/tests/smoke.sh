#!/bin/bash
# In the emulator: read two cards, let Android close the app and find the same card again, answer one, write one, study another language, then look at every other screen.
cd "$(dirname "$0")/.."; P=pl.codecards; F=0
# Offline until the check for new cards: the app must do with the cards inside it, and for five minutes GitHub can still serve those from before a push. Seen on 2026-12-26: the emulator's network can come back by itself.
net() { adb shell svc wifi $1; adb shell svc data $1; for i in $(seq 30); do adb shell dumpsys connectivity | grep -q "Active default network: $2" && return; sleep 1; done; echo "THE NETWORK DID NOT CHANGE: $1"; F=1; }
dump() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml > smoke_ui.xml 2>/dev/null; }
# Middle of the first thing on the screen whose text or description matches (whole text, extended regex); waits up to 30 s.
where() { python3 - "$1" <<'PY'
import re,sys,xml.etree.ElementTree as E
try: r=E.parse('smoke_ui.xml').getroot()
except Exception: sys.exit()
for n in r.iter('node'):
    if any(re.fullmatch(sys.argv[1],n.get(k) or '') for k in ('text','content-desc')):
        a=list(map(int,re.findall(r'\d+',n.get('bounds'))));
        if a[2]>a[0] and a[3]>a[1]: print((a[0]+a[2])//2,(a[1]+a[3])//2); break
PY
}
find_text() { local i b; for i in $(seq 15); do dump; b=$(where "$1"); [ -n "$b" ] && { echo "$b"; return; }; sleep 2; done; }
screen() { python3 -c "import xml.etree.ElementTree as E;print('  on the screen:',[n.get('text') or n.get('content-desc') for n in E.parse('smoke_ui.xml').getroot().iter('node') if n.get('text') or n.get('content-desc')])"; }
see() { if [ -n "$(find_text "$1")" ]; then echo "seen: $1"; else echo "NOT SEEN: $1"; screen; F=1; fi; }
H=$(adb shell wm size | sed 's/.*x//' | tr -dc 0-9); down() { adb shell input swipe 100 $((H*3/4)) 100 $((H/3)) 1500; sleep 2; }   # slowly, or a long list rolls on past the card
# Looks for it further down when it is below the edge.
seek() { local k; find_text '.+' > /dev/null; for k in 1 2 3 4 5; do dump; [ -n "$(where "$1")" ] && { echo "seen: $1"; return; }; down; done; echo "NOT SEEN: $1"; screen; F=1; }
# Taps it; scrolls down first when it is at or below the edge. What stays in its place after a scroll is a fixed button: tapped there.
tap() { local b old= k; find_text "$1" > /dev/null
  for k in 1 2 3 4 5; do b=$(where "$1"); [ -n "$b" ] && { [ "${b#* }" -lt $((H-90)) ] || [ "$b" = "$old" ]; } && break; old=$b; down; dump; done
  if [ -n "$b" ]; then adb shell input tap $b; sleep 1; echo "tapped: $1"; else echo "NOT FOUND: $1"; screen; F=1; fi; }
net disable none; adb install -r CodeCards.apk || exit 1
adb logcat -c; start() { adb shell am start -W -n $P/.MainActivity | grep -i -E 'error|status'; }; shot() { adb exec-out screencap -p > smoke_$1.png; }; back() { adb shell input keyevent 4; sleep 1; }
start; see 'Read Tidyverse'; shot home
# Reading: one card after the other, and the same one again after Android has closed the app, and after a restart.
tap 'Read Tidyverse'; see 'First ten · 1 of 10'; see 'Share within a store'; seek 'Ask me this card'; shot read; tap 'Next'; see 'First ten · 2 of 10'; see 'One row per what\?'
adb shell input keyevent 3; sleep 2; adb shell am kill $P; sleep 1; [ -z "$(adb shell pidof $P)" ] && echo "Android closed the app in the background" || { echo "NOT CLOSED"; F=1; }
start; see 'First ten · 2 of 10'; back; see 'Read on: First ten'; adb shell am force-stop $P; start; tap 'Read on: First ten'; see 'First ten · 2 of 10'; back
# Questions come only when they are asked for.
tap 'Ask me'; see 'What is share in the first row\?'; shot card
tap 'I have a guess'; shot choices; tap '0\.17'; see '✓ 0\.25 .*'; see '✗ 0\.17 .*'; shot answer
adb shell input keyevent 3; sleep 2; adb shell am kill $P; sleep 1; start; see '1 of 5'; see '✗ 0\.17 .*'; shot again
tap '‹ Home'; tap 'Ask me'; see '2 of 5'; tap '‹ Home'; see 'Read on: First ten'
# "Write it": a wrong line, what R gives for it, then the right ones up to the goal.
tap 'Look up.*'; tap 'summarise.*One row per what.*'; tap 'Write it'; see 'Write it: the total of each store'; see '.*tap the next line'; shot write
tap 'mutate\(total = sum\(amount\)\)'; see 'Not yet\. .*the goal has 2\.'; shot wrong; tap 'Try another line'
tap 'group_by\(store\)'; see 'grouped by store'; tap 'summarise\(total = sum\(amount\)\)'; see '✓ group_by\(\) makes .*'; shot written; tap 'Read on'; see 'First ten · 3 of 10'; back; back
# Another language: only its own cards, and it is still chosen after a restart. A chart is drawn, a report has its relationship.
tap 'ggplot2'; see 'Read ggplot2'; see 'What is worked out first.*'; shot study; adb shell am force-stop $P; start; see 'Read ggplot2'
tap 'Look up.*'; tap '.*First the logs, then the mean.*'; seek 'The chart'; shot chart; back; back
tap 'DAX'; tap 'Two fact tables.*'; shot topic; tap '.*two fact tables, no relationship.*'; see 'Two fact tables · 1 of 11'; seek 'Product 1 → \* Sales, by Item'; shot dax; back; back; tap 'Power Query'; see 'Gaps, types and errors.*'; tap 'Look up.*'; tap '.*An error in one cell.*'; seek 'Error'; shot m; back; back; tap 'Tidyverse'; see 'Read on: First ten'
tap 'More.*'; shot more; tap 'New idea.*'; see 'Open GitHub to send it'; shot idea; back; net enable '[0-9]'; tap 'Check for new cards.*'; see '(No new cards yet|[0-9]+ new cards? arrived)'; tap 'OK'
tap 'Copilot token.*'; see 'Save token'
B=$(python3 - <<'PY'
import re,xml.etree.ElementTree as E
for n in E.parse('smoke_ui.xml').getroot().iter('node'):
    if n.get('class')=='android.widget.EditText': a=list(map(int,re.findall(r'\d+',n.get('bounds')))); print((a[0]+a[2])//2,(a[1]+a[3])//2); break
PY
); [ -n "$B" ] || { echo "NOT FOUND: the token field"; F=1; }
adb shell input tap $B; sleep 2; adb shell input text github_pat_SMOKESMOKESMOKESMOKE7890; sleep 1; adb shell input keyevent 66
see 'It ends in 7890'; shot token
adb shell am force-stop $P; start; tap 'More.*'; see 'Copilot token.*7890'
tap 'Save a backup'; sleep 4; dump; if grep -q "code-cards-" smoke_ui.xml; then echo "seen: the save screen with the backup's name"; else echo "NOT SEEN: the save screen"; F=1; fi
shot backup
adb logcat -d > logcat.txt; if grep -A4 "FATAL EXCEPTION" logcat.txt | grep -q $P; then echo "The app crashed"; F=1; fi
[ $F = 0 ] && echo "SMOKE PASSED" || echo "SMOKE FAILED"; exit $F
