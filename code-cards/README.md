# Code Cards

An Android app to refresh useful functions, one after the other. A card shows a function, a short piece of code, what it gives, and why. Tap a line to see the table after it, or a button to see what other code would give. Next is the next card, and the app goes on where you stopped. Nothing is asked and nothing is counted.

If you want more, a card can ask you: "Ask me this card" shows its question before the answer, and "Write it" lets you build the code by tapping its lines, each answered with the table it gives. "Ask me" on the first screen asks five cards; those come back after some days. All of it works without a connection.

You choose what you study today, and the cards of the others stay away:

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
| Power Query | 25 | M: `null`, types and errors; order, groups and joins (needs app 0.6) |

They are about what surprises somebody who already uses these languages. Every result shown, including the wrong choices and every wrong line, comes from running the code: in R, in DuckDB, and in the engines of Power BI and Power Query. How: [docs/languages.md](docs/languages.md).

## How it works

- `cards/<pack>/`: the cards, one JSON file each ([format](cards/FORMAT.md)). `cards/run.R` runs them, with an engine for each language (`cards/engines.R`); `bash cards/feed.sh` puts the packs in `feed/`. DAX and Power Query run only on Windows: `.github/workflows/dax.yml` and `m.yml` do it, `bash cards/dax.sh` fetches the results.
- `feed/`: the packs an installed app downloads from the main branch, checked by SHA-256 (`feed/index.json`). The packs in `app/assets/packs/` are the ones inside the app.
- `app/`: the app. A WebView page (`index.html`, `app.js`, `logic.js`) and a small Java bridge for the progress file, backup and sharing.
- Progress is kept under each card's permanent id, so new cards and versions never erase it.

## Build and test

`bash tests/run.sh` needs node, playwright, Java 21 and the R of `cards/r-lock.txt` (`PATH=$(bash cards/r.sh ~/r):$PATH`; other versions give other messages). `bash build.sh` needs `ANDROID_SDK_ROOT` (platform 36, build-tools 36.0.0) and a `signing.env` with `KS_FILE` and `KS_PASS`. No Gradle, no third-party libraries in the app.

## Copilot

`.github/workflows/cards.yml` lets GitHub Copilot write tidyverse cards. The owner opens an issue titled `Cards: <idea>`, by hand or from the app (More, New idea); Copilot writes five cards, R runs them, and cards that pass go to a branch for reading and merging. Refused cards go back to Copilot once with the reasons; a card refused twice is left out, and the issue gets the reasons. Closing and reopening the issue starts a new try.

It needs one secret, `COPILOT_TOKEN`: a fine-grained personal access token with the permission "Copilot Requests". Without it the workflow stops and says so. First real run: 2026-12-23, five cards written, two refused by R.
