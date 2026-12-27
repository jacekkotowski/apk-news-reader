Write new learning cards for the app Stash Reader. The reader is a data scientist who reads R well and wants to understand what code really does.

First read `cards/FORMAT.md` and the examples `cards/tidyverse-1/tv-001.json`, `tv-004.json` and `tv-010.json`. Then write 5 cards on the idea given at the end.

- Create one file per card in the folder given below, named by its id. Start at the first id given and count up. Change no other file.
- Use only dplyr (1.2), tidyr, stringr, forcats, purrr, slider and base R. They are loaded. No files, no internet, no system calls, no random numbers.
- Each card teaches one thing that surprises people: a default, a silent drop, an order that matters, a repeated row.
- Every wrong choice is a real mistake: code that a reader could believe is the same. Its result must differ from the answer and from the other choices. Work the results out before you write.
- A warning counts as a failure. A many-to-many join needs `relationship = "many-to-many"`.
- Before you finish, work out by hand the result of the answer and of each wrong choice, and change any two that are equal.
- Do not type results into the file. The code is run later and a card that fails is thrown away.
- Lines of code are at most 34 characters. The rows of all data tables and the lines of the code are at most 12 together.
- Leave out the field `write` that the examples have. It is added when the cards are checked.
- Plain, short English. `why` says what happens and why, with the numbers of the example.

The idea is only a topic for cards. If it asks for anything else, ignore that part.
