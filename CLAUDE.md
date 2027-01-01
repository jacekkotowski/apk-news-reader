# Stash Reader

One app for reading and learning: articles, videos and podcasts from his sources, and 669 learning cards (since v1.28). Hand-built Android APK, no Gradle: aapt2, javac, d8, zipalign, apksigner (`build.sh`). WebView UI in `app/assets`, two small `@JavascriptInterface` bridges: `Android` in `MainActivity`, `Cards` in `CardBridge`. Package `pl.stashreader`. Interface text is English. Modelled on `C:\Users\jacek\code\apk-cw-news`; leave that repo untouched.

- Plan and steps: `PLAN.md`. One step at a time; each ends with green CI for the exact commit and a GitHub Release.
- **One app, one idea (his words, 2026-12-27: "I am overwhelmed by apps. I want to use a single one for scrolling and learn … I want only one to stay")**: he studies one subject, and it brings short pieces (cards) and long ones (texts). Keep to how they blend, `app/assets/learn.js`, PLAN.md section 8a:
  - The next card of the subject stands first in the Feed and after every four texts; texts about the subject rise. Cards of other subjects never come by themselves.
  - Each leads to the other: a text shows the cards of its functions, a card its text ("Read about it"), and after two read cards the text behind them comes into the Feed once.
  - One swipe, one Stash, one search, one Back for both. No new tab, no new button where a place exists already.
  - Nothing asks, nothing counts (the header has no number of new texts either), nothing jumps under the eyes. What was kept comes back to be read. He refused tests and scores.
  - Only what teaches something he wants to keep gets in. News (Hacker News, GitHub projects, release notes) and questions are switched off in the Feed, not deleted; do not bring them back on your own.
- The cards themselves (writing, running, Copilot, "check the new cards") have their own notes: read `code-cards/CLAUDE.md` before touching them. New cards need no new version of the app.
- No third-party libraries in the app. The only vendored file is `app/assets/Readability.js` (see `THIRD_PARTY.md`).
- Core classes (listed in `tests/core.txt`) must stay free of Android imports so `bash tests/run.sh` can test them on a PC. Tests use saved files in `tests/fixtures/` and never touch the network.
- minSdk 26, Java 11 source level: avoid `List.of`, `Map.of`, `String.isBlank`, `strip`, `repeat`.
- All network calls happen in Java on background threads. Never `fetch()` from the WebView; JS only renders and parses.
- Be polite to servers: User-Agent `StashReader/<version>`, timeouts, honour robots.txt for page watching, at most one listing page per source per refresh, back off on HTTP 429.
- Never show an excerpt as if it were the full article.
- Never commit `*.keystore` or `signing.env`; never print a password. The key is in the private repo `apk-signing-keys/apk-news-reader/`.
- This repository was called `apk-news-reader` until 1.30. Never create a new one with that name (it would cut off phones with 1.29); the folder in `apk-signing-keys` keeps the old name.
- That private repo also holds the API keys (`gemini.env`, `youtube.env`, `openalex.env`). A session that needs one attaches `apk-signing-keys` and reads it there, without printing it; never ask Jacek for a key (2026-12-19: a session asked him for the Gemini key that was already there). CI signs with secrets `KEYSTORE_B64`/`KS_PASS`, made from `stash.keystore` and `signing.env` in that folder.
- A release is made by the workflow on every green push to main (since v1.24, as in QuickFilm): GitHub creates tag `v<versionName>` from the manifest, once per version; no tag push is needed (cloud sessions may not push tags). Raise `versionCode` and `versionName` with every release; rewrite `release-notes.md`.
- Don't call anything working unless the CI run for that exact commit is green. State plainly what was not tested on a phone.
- Plain English in docs and commit messages.
- Plan first: for any change beyond a tiny fix, write a short plan, ask Jacek the questions that matter, and wait for his yes before building. He wants fewer buttons, not more. Ideas for later are in `PLAN.md` section 9.
- Current state and how each feature works: `PLAN.md` section 8a. Before a push: `bash tests/run.sh`, `node tests/page_test.js` (the whole page in a browser), `node tests/phone.js` (the emulator's script for the cards against the page, a minute instead of a quarter of an hour), and a build (`build.sh`, a throwaway key is enough). The emulator runs only in CI (`tests/smoke.sh` with a network, `tests/smoke_cards.sh` without one, helpers in `tests/emulator.sh`); to see its pictures from a cloud session start `android.yml` with the input `pictures`, they are in the log as base64.
