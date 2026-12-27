# What both emulator tests use (. tests/emulator.sh): find something by its words, tap it, look whether it is there. Patterns are whole texts, extended regex.
P=pl.stashreader; F=0
dump() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml > smoke_ui.xml 2>/dev/null; }
# Middle of the first thing on the screen whose text or description matches, now.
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
# The same, but it may take up to 30 s to come.
find_text() { local i b; for i in $(seq 15); do dump; b=$(where "$1"); [ -n "$b" ] && { echo "$b"; return; }; sleep 2; done; }
# Everything the page has, also below the edge: one line in the log.
all() { dump; python3 -c "import xml.etree.ElementTree as E;print('$1:',' | '.join(t for t in (n.get('text') for n in E.parse('smoke_ui.xml').getroot().iter('node')) if t)[:9000])"; }
screen() { python3 -c "import xml.etree.ElementTree as E;print('  on the screen:',[n.get('text') or n.get('content-desc') for n in E.parse('smoke_ui.xml').getroot().iter('node') if n.get('text') or n.get('content-desc')])"; }
see() { if [ -n "$(find_text "$1")" ]; then echo "seen: $1"; else echo "NOT SEEN: $1"; screen; F=1; fi; }
H=$(adb shell wm size | sed 's/.*x//' | tr -dc 0-9); W=$(adb shell wm size | sed 's/.*: *//;s/x.*//' | tr -dc 0-9)
down() { adb shell input swipe $((W/3)) $((H*3/4)) $((W/3)) $((H/3)) 1500; sleep 2; }   # slowly, or a long list rolls on past the card
# Looks for it further down when it is below the edge.
seek() { local k; find_text '.+' > /dev/null; for k in 1 2 3 4 5 6; do dump; [ -n "$(where "$1")" ] && { echo "seen: $1"; return; }; down; done; echo "NOT SEEN: $1"; screen; F=1; }
# Taps it; scrolls down first when it is at or below the edge. What stays in its place after a scroll is a fixed button: tapped there.
tap() { local b old= k; find_text "$1" > /dev/null
  for k in 1 2 3 4 5; do b=$(where "$1"); [ -n "$b" ] && { [ "${b#* }" -lt $((H-90)) ] || [ "$b" = "$old" ]; } && break; old=$b; down; dump; done
  if [ -n "$b" ]; then adb shell input tap $b; sleep 1; echo "tapped: $1"; else echo "NOT FOUND: $1"; screen; F=1; fi; }
# Moves it to the right with a finger: keep.
keep() { local b=$(find_text "$1"); if [ -n "$b" ]; then adb shell input swipe $((W*12/100)) ${b#* } $((W*88/100)) ${b#* } 250; echo "swiped: $1"; else echo "NOT FOUND: $1"; screen; F=1; fi; }
start() { adb shell am start -W -n $P/.MainActivity | grep -i -E 'error|status'; }; back() { adb shell input keyevent 4; sleep 1; }
# With PICTURES=1 (workflow input) every picture is also in the log as base64: a session that cannot fetch files from GitHub can still look at them.
shot() { adb exec-out screencap -p > smoke_$1.png; [ -z "$PICTURES" ] || { echo "PICTURE $1 $(base64 -w0 smoke_$1.png)"; }; }
ended() { adb logcat -d > logcat.txt; if grep -A4 "FATAL EXCEPTION" logcat.txt | grep -q $P; then echo "The app crashed"; grep -A12 "FATAL EXCEPTION" logcat.txt | head -40; F=1; fi; [ $F = 0 ] && echo "PASSED" || echo "FAILED"; exit $F; }
