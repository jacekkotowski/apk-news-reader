#!/bin/bash
# In the emulator, the learning cards inside the reader: they stand in the Feed without any network, one opens, Next goes on, Android closes the app and the same card is
# there again; keep, the Stash, questions and "Write it", another subject, all cards, a backup saved and restored, new cards from GitHub.
cd "$(dirname "$0")/.."; . tests/emulator.sh
# Offline until the check for new cards: the app must do with the cards inside it, and for five minutes GitHub can still serve those from before a push. Seen on 2026-12-26: the emulator's network can come back by itself.
net() { adb shell svc wifi $1; adb shell svc data $1; for i in $(seq 30); do adb shell dumpsys connectivity | grep -q "Active default network: $2" && return; sleep 1; done; echo "THE NETWORK DID NOT CHANGE: $1"; F=1; }
closed() { adb shell input keyevent 3; sleep 2; adb shell am kill $P; sleep 1; [ -z "$(adb shell pidof $P)" ] && echo "Android closed the app in the background" || { echo "NOT CLOSED"; F=1; }; }
net disable none; adb install -r StashReader.apk || exit 1
adb logcat -c; start; see 'group_by \+ mutate'; see '. run in R'; shot feed
# Reading: the card of the Feed, the next one, and the same one again after Android has closed the app. After a restart the Feed goes on with the third.
tap 'group_by \+ mutate'; see 'First ten · 1 of 10'; see 'Share within a store'; seek 'Ask me this card'; shot read; tap 'Next'; see 'First ten · 2 of 10'; see 'One row per what\?'
closed; start; see 'First ten · 2 of 10'; back; see 'filter \+ NA'
# The same swipe as for a text: kept. It is in the Stash and opens there.
keep 'filter \+ NA'; see 'Kept\. It comes back tomorrow\.|left_join'; tap 'Stash'; see 'filter \+ NA'; shot stash; tap 'filter \+ NA'; see '✓ Kept'; back
# Another subject: its cards come in the Feed, and it is still chosen after a restart. A chart is drawn, a report has its relationship.
tap 'Topics'; see '(?i)study now'; shot topics; tap 'ggplot2'; tap 'Feed'; see 'after_stat\(prop\)'; shot chart; adb shell am force-stop $P; start; see 'ggplot2'
tap 'Topics'; tap 'All cards.*'; see 'Read (ggplot2|on: What is worked out first)'; tap 'DAX'; tap 'Two fact tables.*'; shot topic; tap '.*two fact tables, no relationship.*'; see 'Two fact tables · 1 of 11'; seek 'Product 1 → \* Sales, by Item'; shot dax; back; back
tap 'Power Query'; see 'Gaps, types and errors.*'; tap 'Look up.*'; tap '.*An error in one cell.*'; seek 'Error'; shot m; back; back; tap 'Tidyverse'; see 'Read on: First ten'
# Questions come only when they are asked for.
tap 'Ask me'; see 'What is share in the first row\?'; tap 'I have a guess'; tap '0\.17'; see '✓ 0\.25 .*'; see '✗ 0\.17 .*'; shot answer; closed; start; see '(.* · )?1 of 5'; see '✗ 0\.17 .*'; back
# "Write it": a wrong line, what R gives for it, then the right ones up to the goal.
tap 'Look up.*'; tap 'summarise.*One row per what.*'; tap 'Write it'; see 'Write it: the total of each store'; tap 'mutate\(total = sum\(amount\)\)'; see 'Not yet\. .*the goal has 2\.'; shot wrong; tap 'Try another line'
tap 'group_by\(store\)'; see 'grouped by store'; tap 'summarise\(total = sum\(amount\)\)'; see '✓ group_by\(\) makes .*'; shot written; tap 'Read on'; see 'First ten · 3 of 10'; back; back
# A backup is saved with the phone's own file screen, and the same file is restored.
tap 'More.*'; shot more; tap 'New idea.*'; see 'Open GitHub to send it'; back; tap 'Save a backup'; see 'cards-[0-9-]+\.json'; tap '(?i)save'; see 'Backup saved'; tap 'OK'
tap 'Restore a backup.*'; tap 'cards-[0-9-]+\.json'; see 'Replace your progress\?'; shot restore; tap 'Replace'; see 'Read on: First ten'
# New cards come from this project's folder on GitHub. Before the first version with cards is on main there is no such folder.
tap 'More.*'; net enable '[0-9]'; tap 'Check for new cards.*'
if curl -sf -o /dev/null https://raw.githubusercontent.com/jacekkotowski/apk-stash-reader/main/code-cards/feed/index.json; then see '(No new cards yet|[0-9]+ new cards? arrived)'; else echo "the cards are not on main yet"; see 'GitHub answered 404\.'; fi
tap 'OK'; back
# With a network the text behind a card opens inside the app, and Back is the card again, at the same place.
tap 'Look up.*'; tap 'left_join.*The join that added rows.*'; tap 'Read about it.*'; see 'Two-table verbs \| cran\.r-project\.org'; shot text; back; see 'Read about it.*'
ended
