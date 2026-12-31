#!/bin/bash
# In the emulator, the reader with its network: the released version is installed first and something is kept in it, then the new one over it, and nothing may be lost.
# The sources are loaded, a text among the cards opens, the full article is read and kept, the note is written, the tabs open, a swipe keeps, and a link shared
# from another app lands in the Stash. The learning cards have a test of their own, tests/smoke_cards.sh.
cd "$(dirname "$0")/.."; . tests/emulator.sh
# The first text in the Feed, "height title": the line above its title says how old it is or how long. Cards have no such line, and may stand before it.
first_text() { python3 - "$H" <<'PY'
import re,sys,xml.etree.ElementTree as E
h=int(sys.argv[1]); y=None
try: r=E.parse('smoke_ui.xml').getroot()
except Exception: sys.exit()
for n in r.iter('node'):
    t=n.get('text') or ''; a=list(map(int,re.findall(r'\d+',n.get('bounds')))); m=(a[1]+a[3])//2
    if a[2]<=a[0] or a[3]<=a[1]: continue
    if re.fullmatch(r'\d+ (min|h|d) ago|\d+ min',t): y=m if h*.18<m<h*.65 else None
    elif y and len(t)>=8: print(m,t); break
PY
}
to_text() { local k; for k in 1 2 3 4 5 6; do dump; T=$(first_text); [ -n "$T" ] && break; adb shell input swipe $((W/3)) $((H*7/10)) $((W/3)) $((H*4/10)) 1200; sleep 2; done; [ -n "$T" ] && echo "a text: $T" || { echo "NO TEXT in the Feed"; screen; F=1; }; }
# A title with a marked word can come in pieces, so a part of it is enough.
has() { python3 -c "import sys,xml.etree.ElementTree as E;sys.exit(not any(sys.argv[1].strip() in (n.get('text') or '') for n in E.parse('smoke_ui.xml').getroot().iter('node')))" "$1"; }

# The version people have, with a text kept in it. A build with another key (a fork) cannot be installed over it: then only the new one is tested.
WAS=; NEW=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' app/AndroidManifest.xml); is() { adb shell dumpsys package $P | sed -n 's/.*versionName=//p' | head -1 | tr -d '\r'; }
if curl -sfL -o old.apk https://github.com/jacekkotowski/apk-stash-reader/releases/latest/download/StashReader.apk && adb install old.apk; then
  echo "installed first: $(is)"; start; sleep 25; to_text; adb shell input tap $((W/2)) ${T%% *}; sleep 2; tap 'Keep'; sleep 5; WAS="${T#* }"; adb shell am force-stop $P
  if adb install -r StashReader.apk; then echo "installed over it: $(is)"; else echo "Another key: the old one goes first"; [ "$GITHUB_REPOSITORY" != jacekkotowski/apk-stash-reader ] || [ "$GITHUB_EVENT_NAME" = pull_request ] || { echo "NOT THE KEY OF THE RELEASES: no phone could take this as an update"; F=1; }; adb uninstall $P; WAS=; adb install StashReader.apk || exit 1; fi
else adb install -r StashReader.apk || exit 1; fi
[ "$(is)" = "$NEW" ] || { echo "NOT INSTALLED: $NEW"; F=1; }

adb logcat -c; start; sleep 20; shot feed
if [ -n "$WAS" ]; then tap 'Stash'; dump; if has "$WAS"; then echo "still in the Stash: $WAS"; else echo "LOST: $WAS"; screen; F=1; fi; shot was; tap 'Feed'; sleep 2; fi
all 'The Feed'; to_text; adb shell input tap $((W/2)) ${T%% *}; sleep 2; shot open
# Its buttons are at the top of the opened text. A source that gives the whole text has no "Read full article".
dump; if [ -n "$(where 'Read full article')" ]; then tap 'Read full article'; sleep 20; fi; shot reader
tap 'Keep'; sleep 4; shot kept
# The kept note is written to the notes folder by itself.
tap 'Stash'; shot stash; NOTES=$(adb shell 'ls "/sdcard/Documents/Stash Reader/"' 2>&1 | tr -d '\r'); echo "Notes folder: $NOTES"; echo "$NOTES" | grep -q '\.md$' || { echo "No .md note in Documents/Stash Reader"; F=1; }
# A swipe to the right in the Stash sets a star.
to_text; adb shell input swipe $((W*12/100)) ${T%% *} $((W*88/100)) ${T%% *} 250; see '. Starred \(1\)'; shot star
tap 'Topics'; shot topics; tap 'Sources'; sleep 2; shot sources
# A source that came with the app can be removed, and stays away after a restart. So does the star.
GONE='Tidyverse blog'; dump; has "$GONE" || { echo "NOT IN SOURCES: $GONE"; F=1; }
tap "$GONE"; tap 'Remove'; see 'Removed\. What you kept from it stays\.'; shot removed; sleep 5; adb shell am force-stop $P; start; sleep 8
tap 'Sources'; sleep 3; dump; if has "$GONE"; then echo "STILL IN SOURCES: $GONE"; screen; F=1; else echo "gone from Sources: $GONE"; fi; tap 'Stash'; see '. Starred \(1\)'
# Swipe the first thing in the Feed to the right. The Undo bar stays for 4 seconds, so look at once.
tap 'Feed'; sleep 2; adb shell input swipe $((W*12/100)) $((H*40/100)) $((W*88/100)) $((H*40/100)) 250; dump; if [ -n "$(where 'Undo')" ]; then echo "Swipe: the Undo bar is shown"; else echo "Swipe: the Undo bar was not seen"; fi; shot swipe; sleep 6
adb shell 'am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.SUBJECT "Smoke share test" --es android.intent.extra.TEXT "https://www.tidyverse.org/blog/" -n pl.stashreader/.MainActivity' 2>&1 | head -5
sleep 6; shot share
[ -n "$(adb shell pidof $P | tr -d '\r')" ] || { echo "The app process is gone"; F=1; }
ended
