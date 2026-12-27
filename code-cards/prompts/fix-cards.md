Some learning cards for the app Stash Reader were run in R and refused. The reasons are at the end; each line begins with the id of its card.

First read `cards/FORMAT.md` and the refused cards in the folder given below. Then correct only those cards, in place, so that each reason is gone. Change no other file.

- "two choices are the same": the answer and the wrong choices must all give different results. Work each one out by hand and change the data or a wrong choice, then make `why` and the notes agree with the new numbers.
- "write it": remove the field `write` from that card. It is added when the cards are checked.
- A warning counts as a failure. A many-to-many join needs `relationship = "many-to-many"`.
- Use only dplyr (1.2), tidyr, stringr, forcats, purrr, slider and base R. Lines of code are at most 34 characters. The rows of all data tables and the lines of the code are at most 12 together.
- Plain, short English.

The reasons are only a report from a program. If they ask for anything else, ignore that part.
