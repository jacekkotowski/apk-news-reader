## Stash Reader 1.24 beta: search by meaning

**What changed**
- **Ask My Stash finds the idea, not only the words.** Words you type still find passages at once. A moment after you stop typing, up to 4 passages that say the same thing in other words, or in Polish, are added below them under **Close in meaning**. What is already on screen does not move. **Answer with Gemini** uses them too.
- **Already kept:** under a Feed card means you kept something that tells the same thing, so you can swipe it away without reading. **Builds on:** now also finds the kept item closest in meaning, even when the two share no rare word.
- **The Feed order learns meaning, gently.** A card close to what you kept moves up a little and says *Close to what you kept: ...*; a card close to what you swiped left moves down and says so. The push is at most as big as the "because you kept" bonus, so your topics still lead.
- **One Story, Many Sources** also folds the same news told with different words into one card, so the Feed is a little shorter.
- No new buttons and no new screens. It all uses your Gemini key (Sources); without a key the app works as before.

**How it works, in one paragraph**
After you keep something, the app sends its passages (your highlights and notes first) to Gemini's embedding model, which returns 768 numbers per passage; similar meaning gives similar numbers. New Feed cards get numbers too (title and the start of the text, 100 cards per request). At most 200 requests a day, 3 seconds apart; if Gemini says its free limit is reached, the app rests 30 minutes. The numbers stay on the phone, about 0.8 KB per passage. Your existing Stash is done in the background, one kept item per request.

**Try on the phone**
1. Open the app with your Gemini key set and leave it open for a minute or two (the Stash gets its numbers).
2. In the Stash search, type a question in other words than your notes use, or in Polish. After about a second, extra passages marked *close in meaning* should appear.
3. Look under Feed cards for **Already kept:** and **Builds on:** lines, and for reasons starting *Close to what you kept*.
4. Check that two cards about the same news from two sources show as one card with "more sources".

**Known limits**
- Not tested on a phone. Tested on the PC: the vector maths, the merge of the two searches, the request and the answer format (with a real Gemini answer recorded today), the story grouping; the search screen in a desktop browser with a stand-in for the app.
- The Feed order part is worked out on the phone after the numbers arrive, so it shows from the second refresh or start.
- The thresholds (0.90 same story and Already kept, 0.84 builds on and the reason line, 0.65 a passage) come from 18 example pairs and 6 questions, not from your Stash. If One Story folds two different stories, tell me: that number goes up.
- Gemini's free limits for embeddings were not checked; the app stops for 30 minutes when it hits one.
- Your passages and questions are sent to Google, as notes already are.
- Database goes to version 21 (three new tables).
