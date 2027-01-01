# The learning cards of Stash Reader

669 cards to refresh useful functions. A card shows a function, a short piece of code, what it gives, and why. They stand in the Feed of Stash Reader between the texts: the next card of the subject you study, four texts, the next card. Tap one and Next goes on through the subject. Nothing is asked and nothing is counted.

If you want more, a card can ask you: "Ask me this card" shows its question before the answer, and "Write it" lets you build the code by tapping its lines, each answered with the table it gives. All of it works without a connection.

You choose what you study (Topics, Study now), and the cards of the others stay away:

| Subject | Cards | About |
|---|---|---|
| Tidyverse | 226 | handy functions, dplyr, tidyr, joins, window functions, moving windows (slider), text and patterns (stringr), factors (forcats), lists, files and many models (purrr), dates, gaps and sessions (lubridate), your own functions (`{{ }}`, `...`) and how to check them (testthat), JSON from a web service (jsonlite), files too big for the memory (duckplyr), missing values (naniar), checking a table that comes every day (pointblank) |
| SQL | 45 | window functions in DuckDB: running totals, ranks and gaps; frames, shares and ties; joins that lose or double rows, `NULL`, `PIVOT`, `ASOF`, recursion |
| DAX | 37 | `CALCULATE`; two fact tables of different level, such as sales by day and a budget by month; time: last year, a business year, 12 months, stock, new clients |
| ggplot2 | 28 | what is worked out before anything is drawn; what is new since 3.5 and 4.0; what a picture does to the numbers |
| Tidymodels | 180 | a study path in 18 numbered stages: splits, recipes, gaps, bins and curves, too many categories, embed, dates and time (timetk), tuning, the last model, workflow sets, faster searches (racing, annealing, Bayes) and tricks that save time, rare classes, evaluation (numbers, classes), DALEX, clusters (tidyclust) and how to tune them |
| Statistics | 69 | what the numbers of a model say; A/B tests, from the number of clients to the value in euros; curves with mgcv (GAM), corners with earth (MARS), shops and clients in mixed models with lme4 |
| plotly | 19 | traces, colours and order; axes, labels and `ggplotly()` |
| leaflet | 23 | maps: zoom, backgrounds and layers; points, colours, legends, clusters. The land is a plain drawing, not real tiles |
| Power Query | 25 | M: `null`, types and errors; order, groups and joins |

They are about what surprises somebody who already uses these languages. Every result shown, including the wrong choices and every wrong line, comes from running the code: in R, in DuckDB, and in the engines of Power BI and Power Query. How: [docs/languages.md](docs/languages.md).

## Where things are

- `cards/<pack>/`: the cards, one JSON file each ([format](cards/FORMAT.md)). `cards/run.R` runs them, with an engine for each language (`cards/engines.R`); `bash cards/feed.sh` puts the packs in `feed/`. DAX and Power Query run only on Windows: `.github/workflows/dax.yml` and `m.yml` do it, `bash cards/dax.sh` fetches the results.
- `cards/ideas.txt`: the same idea in other tools, one line each: idea, what differs, cards.
- `cards/guides.txt`: the text behind the cards, one line each: address, minutes, who wrote it, title, cards. `cards/subjects.json`: the words by which the reader knows a text about a subject. `cards/ask.txt`: the functions that "Ask for cards" may name, those Copilot can write about. All three go into `feed/index.json` (`cards/feed_index.js`).
- `feed/`: the packs. `build.sh` puts them into the app, and an installed app downloads newer ones from the main branch, checked by SHA-256. So new cards reach the phone without a new version of the app.
- The screens are part of the app: `../app/assets/cards/` (the cards' own screens), `../app/assets/learn.js` (how they live with the texts).
- Progress is kept under each card's permanent id, so new cards and versions never erase it.

## Test

`bash tests/run.sh` needs node, playwright and the R of `cards/r-lock.txt` (`PATH=$(bash cards/r.sh ~/r):$PATH`; other versions give other messages).

## Copilot writes new cards

`.github/workflows/ideas.yml` lets GitHub Copilot write tidyverse cards. The owner opens an issue titled `Cards: <idea>`, by hand or from the app: under a text that uses functions without a card ("Ask for cards"), or in All cards, More, New idea. Copilot writes five cards, R runs them, and cards that pass go to a branch for reading and merging. Refused cards go back to Copilot once with the reasons; a card refused twice is left out, and the issue gets the reasons. Closing and reopening the issue starts a new try.

**There is nothing to set up.** Copilot runs with the token that GitHub gives every workflow (permission `copilot-requests: write`), so no token has to be made, kept or renewed. Tried in this repository on 2026-12-27 with Copilot CLI 1.0.129: it wrote five cards, R refused four, Copilot corrected them once, and three passed. It needs a personal repository whose owner has Copilot; the Free plan is enough.

The code Copilot writes never runs beside a token: the jobs that ask Copilot run no card, and the jobs that run the cards may only read.
