## Stash Reader 1.28: learning cards and texts in one app

Code Cards has moved into Stash Reader, with all of its 652 cards. There is one app to scroll now, and it teaches with short pieces and long ones.

**What is new**
- **Cards in the Feed.** The next card of the subject you study stands first, and another one after every four texts. It shows a function, a short piece of code, why it matters, and what the code gives. Tap it, and Next goes on through the subject. Nothing is asked and nothing is counted.
- **One subject steers both.** In Topics, **Study now** chooses it. Its cards come into the Feed and texts about it move up. The cards of all other subjects stay away.
- **Each leads to the other.** Under a text stand the cards for the functions it uses. A card has **Read about it**, the longer text behind it, opened inside the app. When you have read cards of a topic, that longer text comes into the Feed by itself, once.
- **The same swipe for both.** Right keeps a card like a text: it is in the Stash and comes back tomorrow, then after 3, 7, 21 and 60 days, to be read again. Left leaves it out.
- **One search.** The Stash search finds cards and texts.
- **New cards.** A text that uses functions without a card has **Ask for cards**. GitHub Copilot writes them, R runs them. It needs no token any more.

**What is gone from the Feed**
- Hacker News, new GitHub projects and release notes. They are switched off, not deleted: Sources can turn each one on again.
- Questions. What you kept still comes back, but as something to read, with its answer. The Monday question is gone too.

**New sources:** DuckDB, Haki Benita (SQL), Chris Webb and Gorilla BI (Power Query), Frank Harrell (statistics).

**To bring your progress from Code Cards**
1. In Code Cards: More, Save a backup.
2. Here: Topics, All cards, More, Restore a backup.
3. Then Code Cards can be deleted.

**Calmer**
- The header has no number of new texts any more. A source that fails is named in Sources, not over everything you read.
- No blog fills the Feed: after two texts from one source comes the best one from elsewhere, if there is one about your topics.
- With large text the Refresh button no longer leaves the screen.

**Known limits**
- Not tested on a phone. The emulator in CI opens cards, keeps them, closes and restarts the app, saves and restores a backup, and reads an article. It also installs this version over 1.27: what was kept is still there.
- 47 of the 131 texts behind the cards were opened while this was built. The other 84 were found by search and could not be opened from the build machine. The five new sources loaded in the emulator.
