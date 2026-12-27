# The card format

One card is one file, `cards/<pack>/<id>.json`. `Rscript cards/run.R cards/<pack> feed/<pack>.json` runs it and writes what the app shows. **Results are never typed by hand**: the right answer, the wrong choices and every table come from running the code. dplyr, tidyr, stringr, forcats, purrr and slider are loaded, in the versions of `cards/r-lock.txt` (`PATH=$(bash cards/r.sh ~/r):$PATH` installs exactly that R in some seconds).

| Field | What |
|---|---|
| `id` | Permanent: progress is kept under it. Never reuse or renumber one. The same as the file's name, like `tv-011`. |
| `topic`, `title` | The function, as the lists and the card that is read show it: `add_count()`; a short name for what the card teaches, shown below it, and after a question only with the answer |
| `setup` | R lines that make the tables, small and invented (never real or work data); one table may cover several lines. A cell of a list-column is shown as `[10, 20]`, a table in a cell as `<tibble [3 × 2]>` |
| `code` | The code to read: one pipeline that gives a table, one step a line, `\|>` at the line's end |
| `long` | Optional: a table of `setup` with more than 10 rows -> what one row is: `{"shops": "one for each shop"}`. It is not shown; a line above the code tells its columns, its rows and this text |
| `texts` | Optional: what the code reads that is no table, line by line. A name without a dot is a text, a name with one is a file in a folder of the card's own: `{"answer": ["[{\"id\": 1}]"], "may.csv": ["shop,eur", "A,5"]}`. The app shows them above the code. `{}` gives an empty folder to a card that writes files. The folder is emptied before every run |
| `ask` | One question with one short answer |
| `answer` | R code that takes the answer from the result, which is called `out`: `nrow(out)`, `out$total[1]` |
| `why` | Why the answer is right, one or two sentences |
| `notes` | Optional: the number of a line -> one sentence on the table after it |
| `wrong` | At least two. Each is `code` that a real misunderstanding would give, and `why`: what that code does instead. People who did not pick it can read it too, so not "you picked". The app shows its table too, when that fits a phone |
| `whatif` | At least one: `label`, `code` that gives a table, `say` |
| `write` | Optional: the goal for "Write it", see below. A card without it is only read |

A what if may have `"stops": true`: then its code has to stop, and the card shows the reason in place of a result.

Refused by `run.R`: code that fails or warns, a setup that makes something else than tables, two equal choices, a line over 34 characters, a table over 10 rows, 5 columns or 40 characters, rows of data and lines of code over 12 together (they must fit one screen), the same code as another card in the pack.

## The pack

`pack.json` stands beside the cards: `id` (the folder's name), `lang` (which engine runs the code, `cards/engines.R`), `subject` (what the reader chooses on the first screen; `Tidyverse` when it is missing), `title`, `about` (one line on what the topic is about), `rules` (three to six sentences, "In short"), `packages` (R packages to load besides the ones above), and `order` when the cards do not follow their numbers (every id of the folder once; a study path). The setup is R in every language.

| `lang` | The code is | What differs |
|---|---|---|
| `R` | one pipeline, `\|>` at the line's end; before it may stand the functions that it uses (`top <- function(d, n) {…}`) | the lines of a function and the first line of the pipeline are one step; `test_that()` as the last step gives a table: the line of each check, its name, and passed, failed or stopped; one text is shown as words |
| `SQL` | one query, run by DuckDB | needs `steps` and `order` |
| `DAX` | one measure, `Name = …`, run by the engine of Power BI | needs `steps`; `relations`, `measures`, `visual` |
| `M` | one `let … in …` of Power Query, run by the engine of its SDK | the steps are found by themselves |
| `ggplot2` | one plot, `+` at the line's end | the result is a picture; a warning is shown under it |
| `plotly` | one chart: `plot_ly()` with `\|>` at the line's end, `subplot()` or `ggplotly()` | the result is a picture; `touch` |
| `leaflet` | one map: `leaflet()` with `\|>` at the line's end | the result is a picture; `touch` |
| `tidymodels` | one pipeline | a recipe, a model, a workflow, a split or a plan of pointblank is shown in words, checks that have run as a table (check, column or part, rows, pass), a plot as a picture; a warning is shown under the result |

A pack in any other language than `R` has format 2, and `M` has format 3. Stash Reader reads all three; the numbers kept older versions of the app Code Cards away from packs they could not show, and a new kind of pack gets a new number for the same reason.

**SQL and DAX are not worked out from the top down**, so the card names its steps itself, in the order in which they are worked out: `steps` is a list of `{lines: [from, to], run: [code that shows what there is after this step], note}`. The last step has no `run`: it gives what the code gives. The app numbers the steps in the code.

**SQL**: `order` lists the columns by which every result is sorted, because rows without an `ORDER BY` come in any order.

**DAX**: a card is one measure in a report.

| Field | What |
|---|---|
| `relations` | `[{from: "Product[Item]", to: "Sales[Item]"}]`: the filter goes from the first table to the second, 1 to \*. Optional: `many: true` (\* to \*), `both: true` (in both directions), `active: false` |
| `measures` | The measures that are given, one text each; they stand grey above the code |
| `visual` | `{by: ["Product[Kind]"], show: ["Sold"], slicer: ["TREATAS({\"food\"}, Product[Kind])"]}`: the columns of the table, other measures beside this one, filters from outside. A wrong choice, a what if or a goal may have its own `visual`, `relations` and `marked` |
| `marked` | Optional: `"Dates[Day]"`, the table is marked as a date table by this column |

A date table has a row for every day, so it is not shown: a table of more than 10 rows whose first column is days without a gap becomes a line above the measure ("Dates: Day, Month; a row for every day, 1 January 2025 to 31 December 2026"). When the days of a card cover more than a year, they are shown with their year.

The results cannot be made here: only the engine inside Power BI Desktop runs DAX, and that needs Windows. They are kept in `results.json` beside the cards, one line for each query. When a card is new or changed: `Rscript cards/run.R` adds its queries to that file and refuses the pack; commit and push it (any branch); `bash cards/dax.sh` waits for GitHub's Windows machine and writes the results; then `bash cards/feed.sh` and push again. `.github/workflows/dax.yml` runs all queries once more on every such push and is red when Power BI gives something else.

**M** (Power Query): the tables of `setup` are written as `#table(type table [...], {...})` before the card's code. The code is a `let`: every step begins with two spaces and `Name =`, the last line is `in Name`. Each step is a step of the card, a note is given by the step's last line, and there is no `steps`. A cell that is an error is shown as `Error`, a missing one as `null`. A text and a number look the same in a table, so a card about types has to show the difference in another way, for example by sorting. The engine needs Windows too, so the results are kept and fetched as those of DAX, with `bash cards/dax.sh m` (about a minute, `.github/workflows/m.yml`).

**ggplot2**: `out` is the plot, so an answer is read from it: `get_layer_data(out)$ymax[1]`, `legend_at(out)` ("right", "inside", "nowhere"), `legend_shows(out, "Rome")` ("name and colour", "only its name", "nothing"). Pictures are 328 by 190, all texts 15 px, as on a phone; `high` makes them higher.

**plotly**: the picture is what plotly.js draws, 328 by 220 (`high` changes it), all texts 15 px. `touch` names the points under the finger, `[[trace, point], ...]` counted from 0, or `[{"x": 2}]` for `hovermode = "x unified"`; their labels are in the picture. A wrong choice, a what if or a goal may have its own. An answer is read from what was drawn: `hover(out)` (the label), `trace(out, 1)` (`$type`, `$name`, `$points`, `$pieces`, `$bars`, `$box`), `axis(out, "y")` (`$type`, `$range`, `$ticks`), `colour(out)`, `facts(out)$legend`. Very dark colours get a thin grey edge, for the dark theme.

**leaflet**: the picture is what Leaflet draws from R's map, 328 by 220 (`high` changes it). There is no network, so the background is a plain drawing of the land (`cards/world.json`, Natural Earth) in the colours of the named provider: never ask about something that only real tiles show, such as streets. `touch` is what the reader does, one after the other: `[{"zoom": 6}]`, `{"click": 0}` and `{"hover": 0}` (the pins first, then the shapes, from 0), `{"open": 1}` opens the control of the layers, `{"tap": "Shops"}` taps a box in it. An answer is read from `facts(out)`: `$zoom`, `$lat`, `$lng`, `$least`, `$most`, `$markers`, `$seen` (pins inside the picture), `$clusters`, `$popups`, `$labels`, `$legend`, `$boxes`, `$tiles`, `$credits`, and from `shape(out, 1)`: `$type`, `$colour`, `$fill`, `$opacity`, `$pixels`, `$seen`. No colour in the picture is a pure grey, because the app turns greys round in the dark theme.

**Random numbers**: `set.seed()` in the setup, or each run gives another result and the card is refused.

**tidymodels**: `look` shows what is inside a value that is no table: the number of a line -> R code on `out`, for example `{"3": "tidy(out, 1)"}`. It may use the tables of `setup` and may be a plot. With ggplot2 among the `packages` there is `curve_of(out, shops, "price", "eur")`: the rows as points and the model as a curve, with the other columns at their mean. The last line has no `look`: it shows what the code gives.

## Write it

The app shows the goal and its table, and the reader builds the code by tapping its lines among wrong ones. `run.R` runs every line at every place where it can be tapped, so the app can answer each tap with the table it gives. A line is right when the goal can still be reached with as many lines as the goal's code has: another right order is accepted without being named.

| Field of `write` | What |
|---|---|
| `goal` | What the table is, up to 50 characters, read after "Write it:", like `the total of each store` |
| `why` | Why the finished code gives it |
| `code` | Optional: the goal's code, when the card's own does not divide into good lines |
| `lines` | Optional: `[3, 5]` when the lines to tap are arguments inside one call, or only some of the steps; the code around them is given. Without it they are the steps after the table |
| `early` | The number of a line -> one sentence, shown when the right line that ends there is tapped too early. Needed for every line that can be |
| `wrong` | At least one, each with `code` and `why`: true wherever the line can be tapped, because the app adds what the table lacks ("This gives 3 rows, the goal has 2.") |

Refused by `run.R`: a goal that is the table itself, a wrong line that leads to the goal wherever it is tapped, more than 4 lines to tap, a line over 37 characters in the finished code, the rows of the goal, the lines of its code and the lines to tap over 16 together (they must fit one screen).
