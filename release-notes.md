## Stash Reader 1.22: recall cards worth answering

**What changed**
- After **Show answer**, a recall card now has a small grey **Not useful** next to Got it and Again tomorrow. It drops **that one question** for good. The article, its highlights and its other cards stay: drop the question about parameters and the one about the idea behind them still comes.
- A dropped question does not come back when the notes are made again.
- New questions from Gemini ask about the idea: why it works, when to use it and when not, or how to apply it to a small case. They no longer ask you to list parameters, arguments or options, unless that list is the point of the article.
- Unchanged: **Got it** brings the card back after 1, 3, 7, 21, then 60 days; **Again tomorrow** brings it back tomorrow and starts that again. At most 5 cards a day.

**Try on the phone**
1. When a recall card appears in the Feed, press **Show answer**, then **Not useful**. It says "Dropped. The article and its other cards stay."
2. Open that article and press **Make notes** again: the dropped question should not come back.
3. Keep a new article about a function or tool and wait for its card: the question should be about why or when, not a list of parameters.

**Known limits**
- Not tested on a phone. Gemini's answers to the new question rules were not tried live; the tests check the request and older recorded answers.
- Cards made before 1.22 keep their questions; only new notes follow the new rules.
- Database version 20 (two new columns on recall cards). Nothing existing is changed.
