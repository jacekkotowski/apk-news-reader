# Runs every card's code for real and writes the pack the app reads.   Run it from the top folder of the project.
#   Rscript cards/run.R <folder of cards> <pack.json> [keep]
# A card is refused (exit 1, every reason printed) if its code fails or warns, two choices are the same,
# or it does not fit a phone. With "keep" the good cards are still written when others are refused (exit 1 only if none is good). The card format is described in cards/FORMAT.md.
`%||%` <- function(a, b) if (is.null(a)) b else a
invisible(Sys.setlocale("LC_ALL", "C.UTF-8"))  # the same order of texts and the same signs on every machine
MAX_LINE <- 34; MAX_ROWS <- 10; MAX_COLS <- 5; MAX_WIDTH <- 40; MAX_SCREEN <- 12  # the last: rows of data and lines of code on one screen
MAX_GOAL <- 50; MAX_CHOICE <- 4; MAX_WRITE <- 37; MAX_BUILD <- 16  # "Write it": characters of the goal, lines to choose from, characters of a line; the last: rows of the goal, lines of code and lines to choose from on one screen
args <- commandArgs(TRUE); dir <- args[1]; out <- args[2]; keep <- identical(args[3], "keep")
pack <- jsonlite::fromJSON(file.path(dir, "pack.json"), simplifyVector = FALSE)
suppressPackageStartupMessages(for (p in c("dplyr", "tidyr", "stringr", "forcats", "purrr", "slider", unlist(pack$packages), "jsonlite")) library(p, character.only = TRUE))
source("cards/svg.R"); source("cards/engines.R"); E <- engines[[pack$lang]]; if (is.null(E)) stop("no engine for the language ", pack$lang)
if (!is.null(E$start)) E$start(dir)
problems <- character()
bad <- function(id, ...) problems <<- unique(c(problems, paste0(id, ": ", gsub("\\s*\n\\s*", " ", paste0(...)))))  # one line for each reason

fmt <- function(x) {
  if (is.numeric(x)) ifelse(is.nan(x), "NaN", ifelse(is.na(x), E$na, format(round(x, 2), trim = TRUE, drop0trailing = TRUE, scientific = FALSE, nsmall = 0)))
  else if (inherits(x, "POSIXct")) { part <- function(f) any(format(x[!is.na(x)], f) != gsub("%.", "00", f)); ifelse(is.na(x), E$na, format(x, paste0("%Y-%m-%d", if (part("%H:%M:%S")) " %H:%M", if (part("%S")) ":%S"))) }   # only as much of the time as the column needs
  else ifelse(is.na(x), E$na, if (is.logical(x)) E$logical(x) else if (inherits(x, "Date") && !is.null(E$date)) format(x, E$date) else as.character(x))
}
# One cell. In a list-column the reader has to see the values, so a short one is written out, [10, 20], and a table or a model by its kind, <tibble [3 x 2]>.
cell <- function(col, i) {
  x <- col[[i]]; if (!is.list(col)) return(if (inherits(col, "POSIXct")) fmt(col)[[i]] else fmt(x))
  if (is.null(x)) "NULL" else if (is.data.frame(x) || is.object(x) && !is.factor(x) || length(x) > 4) paste0("<", pillar::obj_sum(x), ">") else {
    v <- vapply(seq_along(x), function(j) if (is.list(x)) cell(x, j) else fmt(x[[j]]), ""); n <- names(x); paste0("[", paste0(if (length(n)) paste0(n, ": "), v, collapse = ", "), "]")
  }
}
table_of <- function(d) {
  if (inherits(d, "duckplyr_df")) d <- collect(d)                         # rows that are still in a file
  g <- if (is_grouped_df(d)) group_vars(d) else character()
  d <- ungroup(d)
  list(cols = as.list(names(d)),
       rows = lapply(seq_len(nrow(d)), function(i) as.list(unname(vapply(d, cell, "", i)))),
       num = as.list(unname(vapply(d, is.numeric, NA))), groups = as.list(g))
}
# What the app shows for a value: a table, a picture or a few words, and what R warned of (only where the engine lets warnings pass).
show <- function(v) c(if (is.data.frame(v)) table_of(v) else E$show(v), if (!is.null(attr(v, "says"))) list(says = attr(v, "says")))
too_big <- function(t) {                          # the reasons why a table does not fit a phone
  w <- sum(vapply(seq_along(t$cols), function(j) max(nchar(c(t$cols[[j]], vapply(t$rows, function(r) r[[j]], "")))), 0))
  c(if (length(t$rows) > MAX_ROWS) paste0(" has ", length(t$rows), " rows, at most ", MAX_ROWS),
    if (length(t$cols) > MAX_COLS) paste0(" has ", length(t$cols), " columns, at most ", MAX_COLS),
    if (w > MAX_WIDTH) paste0(" is too wide for a phone (", w, " characters, at most ", MAX_WIDTH, ")"))
}
fits <- function(id, what, t) for (r in too_big(t)) bad(id, what, r)
# A fresh copy of the card's tables. The setup is R in every language. A warning counts as a failure: the reader would see it too.
tables_of <- function(setup) {
  env <- new.env(parent = globalenv()); old <- options(warn = 2); on.exit(options(old))
  for (e in parse(text = as.character(setup))) eval(e, env)    # a table may be written over several lines
  env
}
try_run <- function(id, what, card, lines) tryCatch(E$run(card, lines), error = function(e) { bad(id, what, " failed: ", conditionMessage(e)); NULL })
answer <- function(id, what, value, expr) tryCatch({
  v <- suppressMessages(suppressWarnings(eval(parse(text = expr), list(out = value), globalenv())))
  if (length(v) != 1) stop("the answer must be one value, got ", length(v))
  unname(fmt(v))
}, error = function(e) { bad(id, what, ": ", conditionMessage(e)); NULL })
wide <- function(id, what, lines) for (l in lines) if (nchar(l) > MAX_LINE) bad(id, what, " line is ", nchar(l), " characters, at most ", MAX_LINE, ": ", l)

# The lines from..to of the code in pieces, named by the number of the line where each ends. A piece is whole code in itself and ends with `sep`;
# without a `sep`, as in SQL, it ends before the next line that is not indented deeper than its first one.
pieces <- function(code, from, to, sep, wrap = identity) {
  out <- list(); a <- from; ind <- nchar(sub("\\S.*", "", code))
  for (k in from:to) {
    p <- code[a:k]; if (nzchar(sep)) p[length(p)] <- sub(paste0("\\s*\\Q", trimws(sep), "\\E\\s*$"), "", p[length(p)], perl = TRUE)
    if (k < to && (if (nzchar(sep)) p[length(p)] == code[k] else ind[k + 1] > ind[a]) || !E$whole(wrap(p))) next
    out[[as.character(k)]] <- sub(paste0("^ {", ind[a], "}"), "", p); a <- k + 1
  }
  out
}
steps_of <- function(code) pieces(code, 1, length(code), E$sep)
# And back: lines of code for some pieces, each with its indent, `sep` after each and `end` after the last.
join <- function(p, indent = "  ", sep = E$sep, end = "") unlist(lapply(seq_along(p), function(i) {
  l <- paste0(if (i > 1 || indent != "  ") indent, p[[i]]); l[length(l)] <- paste0(l[length(l)], if (i < length(p)) sep else end); l
}))
# "Write it": the app shows the goal's table and offers the lines of its code among wrong ones. Every line that can be tapped is run here,
# at every place where it can be tapped. A line is right when the goal can still be reached with as many lines as the goal's code has.
# The lines are the steps after the table, or with `lines` = [from, to] the steps or the arguments on these lines; then the rest of the code is given.
write_of <- function(id, w, card, code) {
  what <- "write it"; no <- function(...) { bad(id, what, ": ", ...); NULL }
  if (!nzchar(w$goal %||% "") || !nzchar(w$why %||% "")) return(no("needs a goal and a why"))
  if (nchar(w$goal) > MAX_GOAL) no("the goal is ", nchar(w$goal), " characters, at most ", MAX_GOAL)
  card <- with_own(card, w); code <- unlist(w$code %||% code); value <- try_run(id, what, card, code); if (is.null(value)) return(NULL)
  goal <- show(value); if (is.null(goal$cols) && is.null(goal$svg)) return(no("the code must give a table"))
  if (!is.null(goal$cols)) { goal$groups <- list(); fits(id, "the goal's table", goal) }; steps <- if (nzchar(E$sep)) steps_of(code) else list()
  if (is.null(w$lines)) {
    if (length(steps) < 2) return(no("the code needs a step after the table"))
    right <- steps[-1]; from <- as.integer(names(steps)[1]) + 1; to <- length(code); indent <- "  "; sep <- E$sep
  } else {
    from <- w$lines[[1]]; to <- w$lines[[2]]; indent <- sub("\\S.*", "", code[from])
    step <- nzchar(E$sep) && from > 1 && endsWith(code[from - 1], E$sep); sep <- if (step) E$sep else E$arg      # steps after a step, or arguments in a call
    right <- if (from > 1 && (to < length(code) || (step || !nzchar(sep)) && to == length(code)) && from <= to) pieces(code, from, to, sep, if (step) identity else E$args)
    if (!length(right) || names(right)[length(right)] != to) return(no("the lines ", from, " to ", to, " are not whole ", if (step) "steps" else "arguments"))
  }
  first <- code[seq_len(from - 1)]; last <- code[seq_along(code) > to]; end <- if (to < length(code) && nzchar(sep) && endsWith(code[to], sep)) sep else ""
  begin <- if (nzchar(E$sep)) join(steps[as.integer(names(steps)) < from]) else E$begin(first, last)   # what is whole before any line is chosen
  wrong <- lapply(w$wrong, function(x) unlist(x$code)); lines <- unname(c(right, wrong)); all <- seq_along(lines); texts <- vapply(lines, paste, "", collapse = " ")
  if (!length(wrong)) return(no("needs at least one wrong line"))
  if (!all(vapply(w$wrong, function(x) nzchar(x$why %||% ""), NA))) no("every wrong line needs a why")
  if (length(e <- setdiff(names(w$early), names(right)))) no("early names line ", paste(e, collapse = ", "), ", where no line to choose ends")
  if (length(lines) > MAX_CHOICE) no("has ", length(lines), " lines to choose from, at most ", MAX_CHOICE)
  tall <- length(goal$rows) + length(code) + length(unlist(lines))   # a picture takes a place of its own and is measured on the screen
  if (tall > MAX_BUILD) no("the rows of the goal, the lines of code and the lines to choose from are ", tall, " together, at most ", MAX_BUILD, ", so that they fit one screen")
  if (anyDuplicated(texts)) return(no("the same line twice: ", texts[duplicated(texts)][1]))
  code_with <- function(k) if (length(k)) c(first, unlist(lapply(join(lines[k], "", sep, end), function(l) paste0(indent, l))), last) else begin
  same <- function(t) identical(t$cols, goal$cols) && identical(t$rows, goal$rows) && identical(t$svg, goal$svg)
  # What the code with these lines gives: a table, or the reason why R stops, short and in plain words where they are known.
  known <- list()
  gives <- function(k) {
    n <- paste0("k", paste(k, collapse = " ")); if (!is.null(known[[n]])) return(known[[n]])
    known[[n]] <<- tryCatch(show(E$run(card, code_with(k))), error = function(e) {
      while (!is.null(e$parent)) e <- e$parent                                # dplyr wraps the reason in its own
      m <- conditionMessage(e); if (!is.null(E$unfinished) && grepl(E$unfinished, m)) return(list(words = "not whole yet", part = TRUE, reason = E$plain(m)))
      if (grepl("converted from warning", m)) no("the line ", texts[k[length(k)]], " gives a warning: ", m)
      list(stop = E$plain(m))
    })
    known[[n]]
  }
  if (same(gives(integer()))) return(no("the goal is the table itself, nothing is left to write"))
  ways <- list()
  walk <- function(k) for (i in setdiff(all, k)) { j <- c(k, i); t <- gives(j); if (same(t)) ways <<- c(ways, list(j)) else if (is.null(t$stop) && length(j) < length(right)) walk(j) }
  walk(integer())
  if (!any(vapply(ways, identical, NA, seq_along(right)))) return(no("the lines cannot be tapped in their own order, because the code stops before the last of them"))
  begins <- function(k) any(vapply(ways, function(j) length(k) <= length(j) && identical(j[seq_along(k)], as.integer(k)), NA))
  tries <- list()
  offer <- function(k) for (i in setdiff(all, k)) {
    j <- c(k, i); t <- gives(j); ok <- begins(j); done <- ok && same(t); l <- code_with(j)
    if (isTRUE(t$part) && !ok && !length(last)) t <- list(stop = t$reason)      # a wrong line at the end of the code: nothing that follows can make it whole
    if ((n <- max(nchar(l), if (ok && !done) nchar(join(c(lines[i], ""), "", sep)) + nchar(indent))) > MAX_WRITE) no("the line ", texts[i], " is ", n, " characters in the code, at most ", MAX_WRITE)
    if (!is.null(t$cols)) fits(id, paste0(what, ": the table after ", texts[i]), t) else if (nchar(t$stop %||% "") > 80) no("the line ", texts[i], " stops with a message that is too long to show: ", t$stop)
    tries <<- c(tries, list(c(list(built = as.list(k - 1L), line = i - 1L, ok = ok, done = done), t[names(t) != "reason"])))
    if (ok && !done) offer(j)
  }
  offer(integer())
  whys <- c(lapply(names(right), function(n) w$early[[n]] %||% ""), lapply(w$wrong, `[[`, "why"))
  for (i in all) {
    ok <- vapply(Filter(function(t) t$line == i - 1, tries), `[[`, NA, "ok")
    if (i > length(right) && all(ok)) no("the line ", texts[i], " leads to the goal wherever it is tapped, so it is not wrong")
    if (i <= length(right) && !all(ok) && !nzchar(whys[[i]])) no("the line ", texts[i], " can be tapped too early, so early needs a sentence for line ", names(right)[i])
  }
  c(list(goal = w$goal, why = w$why, first = as.list(first), last = as.list(last), indent = indent, sep = sep, end = end, steps = length(right), result = goal),
    if (E$format > 1) list(now = { t <- gives(integer()); if (!is.null(t$cols) && length(too_big(t))) list(words = paste("a table with", length(t$rows), "rows")) else t[names(t) != "reason"] }),   # what the given code makes before a line is chosen
    list(lines = Map(function(l, y) list(code = as.list(l), why = y), lines, whys, USE.NAMES = FALSE), tries = tries))
}

# A wrong choice, a what if or a goal may have its own report (DAX) or its own points under the finger (plotly).
with_own <- function(card, x) { for (n in intersect(c("visual", "relations", "marked", "touch"), names(x))) card[[n]] <- x[[n]]; card }

build <- function(file) {
  c0 <- tryCatch(fromJSON(file, simplifyVector = FALSE), error = function(e) { bad(basename(file), "is not valid JSON"); NULL })
  if (is.null(c0)) return(NULL)
  id <- sub("\\.json$", "", basename(file))
  if (!identical(c0$id, id)) { bad(id, "the id inside the file is not the file's name"); return(NULL) }
  if (!grepl("^[a-z]+-[0-9]{3}$", id)) bad(id, "an id is letters, a dash and three digits")
  need <- c("topic", "title", "setup", "code", "ask", "answer", "why", "wrong", "whatif")
  miss <- need[!need %in% names(c0)]
  if (length(miss)) { bad(id, "missing: ", paste(miss, collapse = ", ")); return(NULL) }
  # Texts and files that the code reads. {"answer": ["{", ...]} is a text called answer; a name with a dot is a file.
  src <- lapply(c0$texts, unlist)
  c0$setup <- c(unlist(Map(function(n, l) { l <- paste0("c(", paste(encodeString(l, quote = '"'), collapse = ", "), ")"); if (grepl(".", n, fixed = TRUE)) paste0("writeLines(", l, ", \"", n, "\")") else paste0(n, " <- paste(", l, ", collapse = \"\\n\")") }, names(src), src)), unlist(c0$setup))
  if (!is.null(c0$texts)) {                                               # a folder of its own, emptied before every run of the code; {} for a card that only writes files
    w <- file.path(tempdir(), id); dir.create(w, showWarnings = FALSE); old <- setwd(w); on.exit(setwd(old))
    c0$setup <- c(paste0("unlink(list.files(\"", w, "\", full.names = TRUE), recursive = TRUE)"), c0$setup)
  }
  setup <- unlist(c0$setup); code <- unlist(c0$code)
  wide(id, "code", code)
  env <- tryCatch(tables_of(setup), error = function(e) { bad(id, "setup failed: ", conditionMessage(e)); NULL }); if (is.null(env)) return(NULL)
  report <- !is.null(E$about)                                             # DAX: some tables beside each other, their relationships and the code of one measure
  place <- function(n) { p <- regexpr(paste0("\\b", n, "\\b"), paste(if (report) setup else code, collapse = "\n")); if (p < 0) Inf else p }
  tables <- ls(env); tables <- tables[order(vapply(tables, place, 0))]   # in the order the code names them: the left table of a join on the left
  tables <- setdiff(tables, names(src)); other <- Filter(function(n) !is.data.frame(get(n, env)), tables)
  if (length(other)) { bad(id, "the setup makes ", paste(other, collapse = ", "), ", which is no table"); return(NULL) }
  long <- unlist(c0$long); if (length(no <- setdiff(names(long), tables))) { bad(id, "long names ", paste(no, collapse = ", "), ", which the setup does not make"); return(NULL) }   # too many rows for a phone: told in a line, too
  for (n in names(long)) if (nrow(get(n, env)) <= MAX_ROWS) bad(id, "table ", n, " is short enough to be shown")
  days <- if (report) Filter(length, lapply(setNames(nm = tables), function(n) E$calendar(n, get(n, env)))); tables <- setdiff(tables, c(names(days), names(long)))   # a date table is told in a line, not shown
  if (report) { d <- do.call(c, unname(lapply(as.list(env), function(t) do.call(c, unname(Filter(function(x) inherits(x, "Date"), as.list(t))))))); E$date <<- if (length(d) && diff(range(d, na.rm = TRUE)) > 366) "%-d %b %y" else "%-d %b" }   # two years: a day needs its year
  data <- lapply(tables, function(n) c(list(name = n), table_of(get(n, env))))
  for (d in data) fits(id, paste0("table ", d$name), d)
  tall <- (if (report) max else sum)(vapply(data, function(d) length(d$rows), 0)) + length(code)
  if (tall > MAX_SCREEN) bad(id, "the rows of data and the lines of code are ", tall, " together, at most ", MAX_SCREEN, ", so that both fit one screen")
  value <- try_run(id, "code", c0, code); if (is.null(value)) return(NULL)
  whole <- show(value); if (is.null(whole$cols) && is.null(whole$svg)) { bad(id, "the code must give a table"); return(NULL) }
  # What there is after every line that ends a step of the pipeline; `look` is R code that shows what is inside a value that is no table. SQL and DAX are not worked out from top to bottom: there the card names the lines
  # of each step, in the order in which they are worked out, and the code that shows what there is after it.
  steps <- list(); cut <- if (nzchar(E$sep)) steps_of(code) else if (!is.null(E$steps)) E$steps(code) else c0$steps
  if (!length(cut)) { bad(id, "needs steps"); return(NULL) }
  for (i in seq_along(cut)) {
    given <- !nzchar(E$sep); k <- if (given) cut[[i]]$lines[[2]] else as.integer(names(cut)[i])
    v <- try_run(id, paste("step", i), c0, if (!given) join(cut[seq_len(i)]) else unlist(cut[[i]]$run %||% code)); if (is.null(v)) return(NULL)
    if (!is.null(l <- c0$look[[as.character(k)]])) v <- tryCatch(suppressWarnings(eval(parse(text = l), c(list(out = v), as.list(env)), globalenv())), error = function(e) { bad(id, "the look after line ", k, " failed: ", conditionMessage(e)); v })
    t <- show(v); if (!is.null(t$cols)) fits(id, paste0("the table after line ", k), t)
    steps <- c(steps, list(c(list(line = k), if (given && is.null(E$steps)) list(from = cut[[i]]$lines[[1]]), list(note = (if (given && is.null(E$steps)) cut[[i]]$note else c0$notes[[as.character(k)]]) %||% ""), t)))
  }
  if (!identical(t, whole)) bad(id, "the last step does not give what the code gives")
  right <- answer(id, "answer", value, c0$answer)
  wrong <- lapply(seq_along(c0$wrong), function(i) {
    w <- c0$wrong[[i]]; what <- paste("wrong choice", i); wl <- unlist(w$code)
    wide(id, what, wl)
    v <- try_run(id, what, with_own(c0, w), wl); if (is.null(v)) return(NULL)
    if (!nzchar(w$why %||% "")) bad(id, what, " has no why")
    t <- show(v)                                    # shown beside the reason when it fits a phone
    c(list(text = answer(id, what, v, w$answer %||% c0$answer), code = as.list(wl), why = w$why), if (is.null(t$cols) || !length(too_big(t))) t)
  })
  texts <- c(right, unlist(lapply(wrong, `[[`, "text")))
  if (length(wrong) < 2) bad(id, "needs at least two wrong choices")
  if (anyDuplicated(texts)) bad(id, "two choices are the same: ", paste(texts, collapse = " | "))
  whatif <- lapply(seq_along(c0$whatif), function(i) {
    w <- c0$whatif[[i]]; what <- paste("what if", i); wl <- unlist(w$code)
    wide(id, what, wl)
    if (isTRUE(w$stops)) {                          # this code has to stop, and the reason is what the card shows
      t <- tryCatch({ E$run(with_own(c0, w), wl); NULL }, error = function(e) { while (!is.null(e$parent)) e <- e$parent; list(stop = E$plain(conditionMessage(e))) })
      if (is.null(t)) { bad(id, what, " should stop, but it runs"); return(NULL) }
    } else { v <- try_run(id, what, with_own(c0, w), wl); if (is.null(v)) return(NULL); t <- show(v); if (!is.null(t$cols)) fits(id, what, t) }
    c(list(label = w$label, code = as.list(wl), say = w$say), t)
  })
  if (length(whatif) < 1) bad(id, "needs at least one what if")
  told <- c(unlist(Map(function(n, l) { l <- gsub("  ", "\u00a0 ", l); if (length(l) == 1) paste0(n, ": ", l) else c(paste0(n, ":"), l) }, names(src), src), use.names = FALSE), vapply(names(long), function(n) { d <- get(n, env); paste0(n, ": ", paste(names(d), collapse = ", "), "; ", nrow(d), " rows, ", long[[n]]) }, ""))
  c(list(id = id, topic = c0$topic, title = c0$title, data = data), if (report) E$about(c0, unname(days)), if (length(told)) list(model = as.list(unname(told))), list(code = as.list(code), ask = c0$ask,
         right = right, why = c0$why, wrong = wrong, steps = steps, whatif = whatif),
    if (!is.null(c0$write)) list(write = write_of(id, c0$write, c0, code)))
}

files <- sort(setdiff(list.files(dir, "\\.json$", full.names = TRUE), file.path(dir, c("pack.json", "results.json"))))
if (!length(files)) { cat("No cards in", dir, "\n"); quit(status = 1) }
if (length(pack$order)) {   # a study path: the cards in the order of the list, not by their number
  ids <- sub("\\.json$", "", basename(files)); path <- unlist(pack$order)
  if (!setequal(ids, path) || anyDuplicated(path)) { cat("REFUSED\n  pack.json: order has to name each card of the folder once:", union(setdiff(ids, path), setdiff(path, ids)), path[duplicated(path)], "\n"); quit(status = 1) }
  files <- files[match(path, ids)]
}
# Pictures take a while, so the cards of such a pack are built side by side.
one <- function(f) { problems <<- character(); c <- build(f); list(card = c, problems = problems) }
done <- if (isTRUE(E$slow)) parallel::mclapply(files, one, mc.cores = parallel::detectCores()) else lapply(files, one)
if (any(broken <- !vapply(done, is.list, NA))) stop(done[broken][[1]])
problems <- unique(unlist(lapply(done, `[[`, "problems"))); cards <- lapply(done, `[[`, "card")
seen <- vapply(cards, function(c) if (is.null(c)) NA_character_ else paste(unlist(c[c("code", if (!is.null(E$about)) c("model", "data"))]), collapse = "\n"), "")  # the same measure in another model is another question
if (!is.null(E$end) && !is.null(new <- E$end(!length(problems)))) { cat("REFUSED\n  ", new, "\n", sep = ""); quit(status = 1) }
dup <- which(duplicated(seen) & !is.na(seen))
for (i in dup) bad(cards[[i]]$id, "has the same code as another card")
if (length(problems)) {
  cat("REFUSED\n", paste0("  ", problems, "\n"), sep = "")
  ids <- sub("\\.json$", "", basename(files))
  good <- !vapply(cards, is.null, NA) & !vapply(ids, function(i) any(startsWith(problems, paste0(i, ": ")) | startsWith(problems, paste0(i, ".json: "))), NA)
  if (!keep || !any(good)) quit(status = 1)
  cards <- unname(cards[good])
}
# Each picture is stored once, and a result has its number.
pics <- unique(grep("^<svg ", unlist(cards), value = TRUE)); if (length(pics)) cards <- rapply(cards, function(v) if (length(v) == 1 && startsWith(v, "<svg ")) match(v, pics) else v, "character", how = "replace")
write(toJSON(c(list(format = if (any(vapply(cards, function(c) !is.null(c$model), NA))) max(2, E$format) else E$format, id = pack$id, lang = pack$lang, title = pack$title), pack[intersect(c("subject", "about", "rules"), names(pack))],
               if (length(pics)) list(pictures = as.list(pics)), list(cards = cards)), auto_unbox = TRUE, pretty = TRUE), out)
cat(length(cards), "cards ran and were written to", out, "\n")
