# How each language is run. Used by run.R. An engine has
#   run(card, lines)  runs lines of code on fresh copies of the card's tables and gives a value; it stops when the code stops or warns
#   show(value)       what the app draws for a value that is no table: list(svg = a picture, says = a warning) or list(words = a few words)
#   whole(lines)      are these lines whole code?       args(lines)  the same lines as they would stand in a call
#   sep, arg          what ends a step of the code and an argument ("" when nothing does)
#   plain(message)    the reason to stop in a few words    unfinished   what the message says when only something at the end is missing yet
#   na, logical       how a missing value and TRUE are written
#   slow              TRUE when the cards should be built side by side
#   format            of the pack: 1 is shown by every version of the app, 2 only since 0.5, 3 (Power Query) only since 0.6
#   steps(lines)      the steps of the code, where neither `sep` nor the card names them
in_words <- function(m) { s <- sub("[.!]?\\s*$", "", strsplit(m, "\n")[[1]][1]); if (grepl("^[A-Z][A-Z]", s)) s else paste0(tolower(substr(s, 1, 1)), substring(s, 2)) }
has <- function(m, pattern) regmatches(m, regexec(pattern, m))[[1]][2]
balanced <- function(p) { s <- gsub('"[^"]*"|\'[^\']*\'', "", paste(p, collapse = "\n")); n <- function(x) nchar(gsub(paste0("[^", x, "]"), "", s)); n("(") == n(")") && n("{") == n("}") }

# Without an ORDER BY a query gives its rows in any order, so a card names the columns that the tables are sorted by before they are shown.
in_order <- function(card, d) { by <- Filter(function(e) all(all.vars(e) %in% names(d)), lapply(card$order, str2lang)); arrange(d, !!!by) }

# A test of testthat has no value. What it says of each check becomes a table: the line of the check, its name, and whether it passed.
checked <- function(e, env) {
  for (x in e[-length(e)]) eval(x, env)
  b <- e[[length(e)]][[3]]; at <- vapply(attr(b, "srcref")[-1], `[[`, 0L, 1); name <- vapply(as.list(b)[-1], function(x) as.character(x[[1]])[1], ""); at <- at[startsWith(name, "expect_")]; name <- name[startsWith(name, "expect_")]
  r <- testthat::ListReporter$new(); r$start_file("card"); testthat::with_reporter(r, eval(e[[length(e)]], env)); r <- r$get_results()[[1]]$results
  if (length(r) != length(at)) stop("the test has ", length(at), " checks and gives ", length(r), " results: ", conditionMessage(r[[length(r)]]))
  tibble::tibble(line = at, check = name, result = vapply(r, function(x) c(expectation_success = "passed", expectation_failure = "failed", expectation_error = "stopped")[[class(x)[1]]], ""))
}

engines <- list()
engines$R <- list(
  format = 1, na = "NA", logical = as.character, sep = " |>", arg = ",",
  whole = function(p) !inherits(try(parse(text = gsub("= _\\b", "= x", p)), silent = TRUE), "try-error"), args = function(p) c("f(", p, ")"),
 
  run = function(card, lines) {
    env <- tables_of(unlist(card$setup)); e <- parse(text = as.character(lines), keep.source = TRUE)   # NULL would read on in run.R itself
    own <- vapply(e[-length(e)], function(x) is.call(x) && identical(x[[1]], as.name("<-")) && is.call(x[[3]]) && identical(x[[3]][[1]], as.name("function")), NA)
    if (!length(e) || !all(own)) stop("the code must be one expression (one pipeline), and before it only the functions that it uses")
    old <- options(warn = 2, dplyr.summarise.inform = FALSE); on.exit(options(old)); l <- e[[length(e)]]
    if (is.call(l) && identical(l[[1]], as.name("test_that"))) return(checked(e, env))
    for (x in e) v <- eval(x, env); v
  },
  show = function(v) if (is.character(v) && length(v) == 1) list(words = unclass(v)) else stop("the result is not a table"),
  plain = function(m) {
    if (!is.na(x <- has(m, "object '([^']+)' not found")) || !is.na(x <- has(m, "[Cc]olumn `([^`]+)` (is not found|doesn't exist)"))) return(paste("there is no column", x))
    if (!is.na(x <- has(m, 'formal argument "([^"]+)" matched by multiple'))) return(paste(x, "is given twice"))
    if (!is.na(x <- has(m, 'Names must be unique[^"]*"([^"]+)"'))) return(paste("two columns would be called", x))
    if (grepl("`...` can't be empty", m, fixed = TRUE)) return("there is no condition")
    m <- sub("^GetQueryResult: Error evaluating duckdb query: ([A-Z]\\w+ )*Error: ", "", m)   # duckplyr names three places before the reason
    if (grepl("Can't convert .* <character> to match type of .* <factor", m)) return("a factor does not take a text that is none of its levels")
    in_words(m)
  })

# ggplot2. A result is a picture, drawn by R as it would be on a phone: 328 px wide, every text 15 px high. R writes each one as SVG, which is made
# small (svg.R) and stored once in the pack. The font of the measuring comes with R's environment, so the numbers are the same on every machine.
# A warning is no failure here: it stands under the picture, as it stands in the console, and often it is the trap itself.
engines$ggplot2 <- local({
  known <- list()
  look <- new.env(parent = globalenv())                                       # the complete themes, at the phone's size
  draw <- function(p, high) {
    f <- file.path(dirname(dirname(R.home())), "fonts"); f <- list(plain = file.path(f, "Ubuntu-R.ttf"), bold = file.path(f, "Ubuntu-B.ttf"))
    s <- svglite::svgstring(width = 328 / 72, height = high / 72, pointsize = 12, user_fonts = list(card = f, sans = f))   # sans: the plots that a package draws with a theme of its own
    # geom_raster() would be a photo inside the picture, and the app cannot turn its greys around in dark mode as it does with the legend.
    for (l in p$layers) if (inherits(l$geom, "GeomRaster")) l$geom <- ggplot2::GeomTile
    print(p); dev.off(); small_svg(as.character(s()))
  }
  list(format = 2, na = "NA", logical = as.character, sep = " +", arg = ",", whole = function(p) engines$R$whole(p), args = engines$R$args,
    plain = function(m) if (grepl("^`data` must be a <data.frame>.*mapping", gsub("\n", " ", m))) "a layer takes one aes(), the second one stands where it expects data" else engines$R$plain(m),
    unfinished = "requires the following missing aesthetics", slow = TRUE,
    start = function(dir) {
      # The width: cli breaks no line of a message then.
      options(lifecycle_verbosity = "warning", cli.width = 1000, device = function(...) grDevices::pdf(NULL))   # old code warns each time, not once in 8 hours; no Rplots.pdf
      # For the answers of the cards, read from what is drawn: where the legend stands, and what it shows for a value.
      legends <- function(p) { g <- ggplotGrob(p); b <- grep("guide-box-", g$layout$name); b <- b[!vapply(g$grobs[b], inherits, NA, "zeroGrob")]; setNames(g$grobs[b], sub("guide-box-", "", g$layout$name[b])) }
      assign("legend_at", function(p) { n <- names(legends(p)); if (length(n)) paste(n, collapse = " and ") else "nowhere" }, globalenv())
      assign("legend_shows", function(p, value) {
        g <- legends(p)[[1]]$grobs[[1]]; key <- g$grobs[grep("^key", g$layout$name)]; i <- match(value, unlist(lapply(g$grobs[grep("^label", g$layout$name)], function(l) l$children[[1]]$label)))
        if (is.na(i)) "nothing" else if (inherits(key[[i]]$children[[2]], "zeroGrob")) "only its name" else "name and colour"
      }, globalenv())
      library(ggplot2); same <- element_text(size = rel(1)); larger <- theme(axis.text = same, legend.text = same, strip.text = same)
      for (n in paste0("theme_", c("gray", "grey", "bw", "minimal", "classic", "light", "void"))) local({ f <- get(n); assign(n, function(...) f(base_size = 15, base_family = "card", ...) + larger, look) })
      set_theme(look$theme_gray())
    },
    run = function(card, lines) {
      k <- paste(c(unlist(card$setup), "\r", lines, card$high), collapse = "\n"); if (!is.null(known[[k]])) return(known[[k]])
      env <- tables_of(unlist(card$setup)); parent.env(env) <- look; e <- parse(text = lines); if (length(e) != 1) stop("the code must be one expression (one plot), not ", length(e))
      said <- character(); note <- function(w) { m <- sub("\\s*\\n.*$", "", sub(":\\s*\\n\\W* ", ": ", cli::ansi_strip(conditionMessage(w)))); if (!grepl("^`geom_smooth[()]+` using", m)) said <<- c(said, m); invokeRestart(if (inherits(w, "warning")) "muffleWarning" else "muffleMessage") }
      p <- withCallingHandlers(eval(e[[1]], env), warning = note, message = note); if (!ggplot2::is_ggplot(p)) stop("the result is no plot")
      svg <- withCallingHandlers(draw(p, card$high %||% 190), warning = note, message = note)
      attr(p, "shown") <- c(list(svg = svg), if (length(said)) list(says = said[1])); known[[k]] <<- p; p
    },
    draw = draw, show = function(v) attr(v, "shown"))
})

# Power Query M. Its engine runs only on Windows, so as with DAX every result comes from a file, here results.json with one line for each query: ["the query", {what it gave}].
# cards/m.ps1 fills it on GitHub's Windows machine. A step of a let is a step of the card; what there is after it is the same let with "in" and the name of that step.
engines$M <- local({
  file <- NULL; at <- list(); used <- character(); new <- 0; quoted <- function(x) as.character(jsonlite::toJSON(x, auto_unbox = TRUE))
  value <- function(x) ifelse(is.na(x), "null", if (is.character(x)) paste0('"', gsub('"', '""', gsub("#(", "#(#)(", x, fixed = TRUE), fixed = TRUE), '"') else if (inherits(x, "Date")) format(x, "#date(%Y, %-m, %-d)") else if (is.logical(x)) tolower(x) else format(x, digits = 15, trim = TRUE, scientific = FALSE))
  type <- function(x) paste0(if (anyNA(x)) "nullable ", if (is.character(x)) "text" else if (inherits(x, "Date")) "date" else if (is.logical(x)) "logical" else "number")
  a_table <- function(n, d) paste0("  ", n, " = #table(type table [", paste(names(d), "=", vapply(d, type, ""), collapse = ", "), "], {", paste0("{", do.call(paste, c(lapply(d, vapply, value, ""), sep = ", ")), "}", collapse = ", "), "})")
  names_at <- function(l) grep("^  [A-Za-z]\\w* =( |$)", l); name <- function(x) sub("^  (\\w+) =.*$", "\\1", x); is_let <- function(l) identical(l[1], "let")
  # While a card is written the last step may not be there yet: then the last one that is there is the result, or the table when there is none.
  whole_let <- function(l, table) {
    if (!is_let(l)) return(l); k <- names_at(l); n <- length(l); if (!length(k)) return(table); if (!grepl("^in \\w+$", l[n])) return(l)
    l[n - 1] <- sub(",\\s*$", "", l[n - 1]); if (!sub("^in ", "", l[n]) %in% name(l[k])) l[n] <- paste("in", name(l[k[length(k)]])); l
  }
  # One cell: a value, or what Power Query shows in its place. A list and a record are written as M writes them.
  text <- function(v) if (is.null(v)) "null" else if (!is.list(v)) fmt(v) else if (is.null(v$k)) stop("a cell of an unknown kind") else switch(v$k, error = "Error", date = format(as.Date(v$v), "%-d %b %Y"), table = paste0("Table (", v$n, if (v$n == 1) " row)" else " rows)"),
    list = paste0("{", paste(vapply(v$v, text, ""), collapse = ", "), "}"), record = paste0("[", paste0(unlist(v$n), " = ", vapply(v$v, text, ""), collapse = ", "), "]"), as.character(v$v))
  column <- function(v) {
    kind <- unique(unlist(lapply(v, function(x) if (is.null(x)) NULL else if (is.list(x)) x$k else class(x)[1]))); one <- function(f, empty) vapply(v, function(x) if (is.null(x)) empty else f(x), empty)
    if (all(kind %in% c("integer", "numeric", "number"))) one(function(x) as.numeric(if (is.list(x)) sub("Infinity", "Inf", x$v) else x), NA_real_)
    else if (identical(kind, "date")) as.Date(one(function(x) x$v, NA_character_)) else if (identical(kind, "logical")) one(identity, NA) else one(text, NA_character_)
  }
  list(format = 3, na = "null", logical = function(x) tolower(as.character(x)), date = "%-d %b %Y", sep = "", arg = ",", whole = balanced, args = identity,
    begin = function(first, last) c(first, last),
    steps = function(l) {
      if (!is_let(l)) return(list(list(lines = c(1, length(l))))); k <- names_at(l); n <- length(l)
      lapply(seq_along(k), function(i) { b <- if (i < length(k)) k[i + 1] - 1 else n - 1; list(lines = c(k[i], b), run = c(l[seq_len(b)], paste("in", name(l[k[i]])))) })
    },
    start = function(dir) {
      file <<- file.path(dir, "results.json"); if (!file.exists(file)) return()
      for (l in grep('^\\["', readLines(file, encoding = "UTF-8"), value = TRUE)) { l <- sub(",$", "", l); q <- jsonlite::fromJSON(l, simplifyVector = FALSE); at[[q[[1]]]] <<- list(line = l, r = if (length(q) > 1) q[[2]]) }
    },
    run = function(card, lines) {
      env <- tables_of(unlist(card$setup)); t <- ls(env); lines <- whole_let(lines, t[1]); q <- paste(c("let", paste0(vapply(t, function(n) a_table(n, get(n, env)), ""), c(rep(",", length(t) - 1), "")), "in", lines), collapse = "\n")
      used <<- c(used, q); if (is.null(at[[q]])) at[[q]] <<- list(line = paste0("[", quoted(q), "]")); r <- at[[q]]$r
      if (is.null(r)) return(tibble(new = (new <<- new + 1)))
      if (!is.null(r$stop)) stop(r$stop); if (is.null(r$cols)) stop("the code gives no table")
      as_tibble(setNames(lapply(seq_along(r$cols), function(j) column(lapply(r$rows, `[[`, j))), unlist(r$cols)))
    },
    show = function(v) stop("the result is not a table"),
    end = function(good) {
      old <- if (good) !names(at) %in% used; if (!new && !any(old)) return(NULL); if (any(old)) at <<- at[!old]
      writeLines(c("[", paste0(vapply(at, `[[`, "", "line"), c(rep(",", length(at) - 1), "")), "]"), file, useBytes = TRUE)
      if (new) paste(new, "times a query has no result yet. They are now in", file, "- cards/dax.sh m gets the results") else paste(sum(old), "results are used by no card any more. They are no longer in", file, "- run it again")
    },
    plain = function(m) {
      m <- sub("^\\[[0-9, -]+\\] ", "", m)
      if (!is.na(x <- has(m, "^The (?:column|field) '([^']+)' of the (?:table|record) wasn't found"))) return(paste("there is no column", x))
      if (!is.na(x <- has(m, "^The field '([^']+)' already exists in the record"))) return(paste("two columns would be called", x))
      if (!is.na(x <- has(m, "^The name '([^']+)' (?:doesn't exist|wasn't recognized)"))) return(paste("there is no", x))
      in_words(m)
    })
})

# Kaleido, plotly's own exporter, is a Chromium that draws what the script `js()` gives as Plotly.toImage(). Used for plotly and for leaflet.
# One of it for each process of R: it is started once and then draws a picture in a few hundredths of a second. Seen on 2026-12-26: when several start at once, one of them
# may never load its page. So nothing is waited for without an end: the one that says nothing is stopped and another one started.
kaleido <- function(js_lines) {
  worker <- list()
  answer <- function(w, sec) { end <- Sys.time() + sec; while (Sys.time() < end) { if (length(r <- readLines(w$b, 1, warn = FALSE))) return(r); Sys.sleep(0.005) }; NULL }
  stop_it <- function(w) { try(system(paste0("kill -9 -", readLines(w$pid, 1)), ignore.stderr = TRUE), silent = TRUE); close(w$a); close(w$b); NULL }
  start <- function() {
    d <- tempfile("kaleido"); dir.create(d); js <- file.path(d, "plotly.js"); io <- file.path(d, c("in", "out")); for (f in io) system2("mkfifo", f)
    writeLines(js_lines(), js)
    # It may see one font only, the one of the ggplot2 cards: widths, and with them the margins, would else be those of the machine.
    e <- dirname(dirname(R.home())); f <- file.path(d, "fonts"); dir.create(f); file.copy(file.path(e, "fonts", c("Ubuntu-R.ttf", "Ubuntu-B.ttf")), f); conf <- file.path(d, "fonts.conf"); pid <- file.path(d, "pid")
    writeLines(paste0("<?xml version='1.0'?><!DOCTYPE fontconfig SYSTEM 'fonts.dtd'><fontconfig><dir>", f, "</dir><cachedir>", d, "</cachedir></fontconfig>"), conf)
    run <- paste0("echo $$ > ", pid, "; (while kill -0 ", Sys.getpid(), "; do sleep 1; done; kill -9 -$$) & FONTCONFIG_FILE=", conf, " exec ", file.path(e, "bin", "kaleido"), " plotly --plotlyjs=", js, " --disable-gpu --no-sandbox --allow-file-access-from-files --disable-breakpad --disable-dev-shm-usage")
    b <- fifo(io[2], "r", blocking = FALSE); system(paste0("setsid sh -c ", shQuote(run), " < ", io[1], " > ", io[2], " 2> /dev/null"), wait = FALSE); w <- list(a = fifo(io[1], "w", blocking = TRUE), b = b, pid = pid)
    if (is.null(answer(w, 20))) stop_it(w) else w                             # the first line says that it is ready
  }
  function(json) {
    pid <- as.character(Sys.getpid()); r <- NULL
    for (i in 1:5) {
      if (is.null(worker[[pid]])) worker[[pid]] <<- start(); w <- worker[[pid]]; if (is.null(w)) next
      writeLines(json, w$a); flush(w$a); if (!is.null(r <- answer(w, 30))) break; worker[[pid]] <<- stop_it(w)
    }
    if (is.null(r)) stop("Kaleido does not answer"); r <- fromJSON(r, simplifyVector = FALSE); if (r$code != 0) stop("the picture: ", r$message)
    fromJSON(utils::URLdecode(sub("^[^,]*,", "", r$result)), simplifyVector = FALSE)
  }
}

# plotly. R makes the chart as it would in RStudio, and plotly.js, the version inside the R package, draws it 328 px wide, every text 15 px high. That needs a browser: Kaleido,
# plotly's own exporter, comes with R's environment, so the pictures are the same on every machine. plotly.js in this folder makes the picture small and tells what is in it.
# `touch` of a card names the points under the finger, [[trace, point], ...] counted from 0; their labels are in the picture.
engines$plotly <- local({
  known <- list(); draw <- kaleido(function() c(readLines(system.file("htmlwidgets/lib/plotlyjs/plotly-latest.min.js", package = "plotly"), warn = FALSE), readLines("cards/plotly.js")))
  look <- list(font = list(size = 15), title = list(font = list(size = 17), x = 0.02), xaxis = list(title = list(font = list(size = 15), standoff = 6), automargin = TRUE), yaxis = list(title = list(font = list(size = 15), standoff = 6), automargin = TRUE),
    hoverlabel = list(bgcolor = "#ffffff", bordercolor = "#444444", font = list(size = 15)))
  list(format = 2, na = "NA", logical = as.character, sep = " |>", arg = ",", whole = function(p) engines$R$whole(p), args = engines$R$args, slow = TRUE,
    plain = function(m) if (!is.na(x <- has(m, "no applicable method for '([^']+)' applied to an object of class .*plotly"))) paste0(x, "() does not take a chart") else engines$R$plain(cli::ansi_strip(m)),
    start = function(dir) {
      # For the answers of the cards, read from what plotly.js has made: hover(out), trace(out)$colour, axis(out, "y")$range, facts(out)$legend.
      f <- function(p) attr(p, "facts"); g <- globalenv()
      assign("facts", f, g); assign("hover", function(p, i = 1) f(p)$hover[[i]], g); assign("trace", function(p, i = 1) lapply(f(p)$traces[[i]], unlist), g); assign("axis", function(p, a = "y") lapply(f(p)$axes[[sub("^([xy])", "\\1axis", a)]], unlist), g)
      # What a reader sees at once: the colour of a trace as a word.
      assign("colour", function(p, i = 1) { k <- f(p)$traces[[i]]$colour; c("#ff0000" = "red", "red" = "red", "#1f77b4" = "blue", "#fc8d62" = "orange", "#66c2a5" = "green", "#ffa500" = "orange")[[k]] }, g)
      engines$ggplot2$start(dir)                                              # a ggplot that is not yet given to ggplotly() is drawn too
    },
    run = function(card, lines) {
      touch <- card$touch; k <- paste(c(unlist(card$setup), "\r", lines, card$high, unlist(touch)), collapse = "\n"); if (!is.null(known[[k]])) return(known[[k]])
      e <- parse(text = lines); if (length(e) != 1) stop("the code must be one expression (one chart), not ", length(e))
      said <- character(); note <- function(w) { m <- sub("\\s*\\n.*$", "", cli::ansi_strip(conditionMessage(w))); if (!grepl("minimal value for n is 3|^No (trace type|scatter mode)", m)) said <<- c(said, m); invokeRestart("muffleWarning") }; hush <- function(m) invokeRestart("muffleMessage")
      p <- withCallingHandlers(eval(e[[1]], tables_of(unlist(card$setup))), warning = note, message = hush); if (ggplot2::is_ggplot(p)) return(engines$ggplot2$run(card, lines))
      if (inherits(p, "plotly")) {
        b <- withCallingHandlers(plotly_build(p), warning = note, message = hush); x <- b$x[c("data", "layout")]; x$data <- unname(x$data); if (identical(unname(unlist(x$layout$margin[c("b", "l", "t", "r")])), c(40, 60, 25, 10))) x$layout$margin <- list(b = 36, l = 40, t = if (is.null(x$layout$title)) 12 else 40, r = 8)
        # ggplotly() and a card's own fonts: every text as large as the look says.
        big <- function(l) { for (k in names(l)) if (is.list(l[[k]])) l[[k]] <- if (k %in% c("font", "tickfont", "titlefont")) modifyList(l[[k]], list(size = 15)) else big(l[[k]]); l }
        x$layout <- big(x$layout); x$layout$template <- list(layout = look); if (length(touch)) x$layout$meta <- list(touch = lapply(touch, as.list))
        r <- draw(paste0('{"format":"svg","width":328,"height":', card$high %||% 220, ',"scale":1,"data":', gsub("\n", " ", plotly:::to_JSON(x)), "}"))
        attr(p, "facts") <- r$facts; attr(p, "shown") <- c(list(svg = r$svg), if (length(said)) list(says = said[1]))
      }
      known[[k]] <<- p; p
    },
    show = function(v) attr(v, "shown") %||% stop("the result is no chart"))
})

# leaflet: the real Leaflet with R's own binding, in the same Chromium. No tiles are fetched: a plain drawing of the land stands for them (leaflet.js).
engines$leaflet <- local({
  known <- list(); of <- function(p, ...) paste(readLines(system.file(..., package = p, mustWork = TRUE), warn = FALSE), collapse = "\n"); h <- "htmlwidgets"
  draw <- kaleido(function() {
    css <- c(of("leaflet", h, "lib/leaflet/leaflet.css"), of("leaflet", h, "lib/leafletfix/leafletfix.css"), of("leaflet", h, "lib/rstudio_leaflet/rstudio_leaflet.css"), of("leaflet", h, "plugins/Leaflet.markercluster/MarkerCluster.css"), of("leaflet", h, "plugins/Leaflet.markercluster/MarkerCluster.Default.css"))
    c("(function () { var define, module, exports;", of("jquerylib", "lib/3.6.0/jquery-3.6.0.min.js"), "})();", "window.HTMLWidgets = { shinyMode: false, widgets: [], widget: function (d) { window.CARD_WIDGET = d; }, dataframeToD3: function (d) { var k = Object.keys(d); return k.length ? d[k[0]].map(function (x, i) { var o = {}; k.forEach(function (n) { o[n] = d[n][i]; }); return o; }) : []; } };",
      vapply(c("lib/leaflet/leaflet.js", "plugins/Leaflet.markercluster/leaflet.markercluster.js", "plugins/Leaflet.markercluster/leaflet.markercluster.freezable.js", "plugins/Leaflet.markercluster/leaflet.markercluster.layersupport.js", "plugins/Leaflet.awesome-markers/leaflet.awesome-markers.min.js"), function(f) of("leaflet", h, f), ""),
      of("leaflet.providers", "leaflet-providers/leaflet-providers.js"), of("leaflet", h, "assets/leaflet.js"), of("leaflet", h, "plugins/leaflet-providers-plugin/leaflet-providers-plugin.js"),
      paste0("window.CARD_CSS = ", toJSON(paste(css, collapse = "\n"), auto_unbox = TRUE), "; window.CARD_WORLD = ", readLines("cards/world.json"), ";"), readLines("cards/leaflet.js"))
  })
  list(format = 2, na = "NA", logical = as.character, sep = " |>", arg = ",", whole = function(p) engines$R$whole(p), args = engines$R$args, slow = TRUE,
    plain = function(m) if (!is.na(x <- has(m, "no applicable method for '([^']+)' applied to"))) paste0(x, "() does not take a map") else engines$R$plain(cli::ansi_strip(m)),
    start = function(dir) {
      # For the answers of the cards: facts(out)$zoom, shape(out, 1)$fill, facts(out)$popups.
      f <- function(p) attr(p, "facts"); g <- globalenv(); assign("facts", f, g); assign("shape", function(p, i = 1) f(p)$shapes[[i]], g)
    },
    run = function(card, lines) {
      touch <- card$touch; k <- paste(c(unlist(card$setup), "\r", lines, card$high, unlist(touch)), collapse = "\n"); if (!is.null(known[[k]])) return(known[[k]])
      e <- parse(text = lines); if (length(e) != 1) stop("the code must be one expression (one map), not ", length(e))
      said <- character(); note <- function(w) { said <<- c(said, sub("\\s*\\n.*$", "", cli::ansi_strip(conditionMessage(w)))); invokeRestart("muffleWarning") }
      p <- withCallingHandlers(eval(e[[1]], tables_of(unlist(card$setup))), warning = note, message = function(m) invokeRestart("muffleMessage"))
      if (inherits(p, "leaflet")) {
        map <- withCallingHandlers(as.character(htmlwidgets:::toJSON(htmlwidgets:::createPayload(p))), warning = note, message = function(m) invokeRestart("muffleMessage"))
        r <- draw(gsub("\n", " ", paste0('{"format":"svg","width":328,"height":', card$high %||% 220, ',"scale":1,"data":{"data":[],"layout":{"map":', map, ',"touch":', toJSON(touch %||% list(), auto_unbox = TRUE), "}}}")))
        attr(p, "facts") <- r$facts; attr(p, "shown") <- c(list(svg = r$svg), if (length(said)) list(says = said[1]))
      }
      known[[k]] <<- p; p
    },
    show = function(v) attr(v, "shown") %||% stop("the result is no map"))
})

# tidymodels: R code whose steps are often no tables, but a recipe, a workflow or a split. A warning stands under the result, as with ggplot2.
engines$tidymodels <- local({
  n_of <- function(n, one) paste0(n, " ", one, if (n == 1) "" else "s")
  kind <- function(class) { k <- c(split = "a split", model_fit = "a fitted model", "\"lm\"" = "a fitted model", workflow = "a workflow", recipe = "a recipe", data.frame = "a table"); c(k[vapply(names(k), grepl, NA, class, fixed = TRUE)], "this")[[1]] }
  # An agent of pointblank after interrogate(), as a table: each check, the rows it looked at and how many passed.
  asked <- function(v) { d <- v$validation_set; one <- vapply(d$column, function(x) paste(unlist(x), collapse = ", "), ""); part <- d$seg_val; tibble::tibble(check = d$assertion_type, !!!if (any(nzchar(one) & one != "NA") && all(is.na(part))) list(column = one), !!!if (!all(is.na(part))) list(part = part), rows = d$n, pass = d$n_passed) }
  # Hundreds of equal points become one path: a line without a length and with round ends is a point. A picture is five times smaller then.
  dots <- function(x) {
    one <- "<circle cx='([-0-9.]+)' cy='([-0-9.]+)' r='([0-9.]+)' style='stroke-width:([0-9.]+);(?:stroke:(#[0-9A-F]{6});)?(?:stroke-opacity:([0-9.]+);)?fill:(#[0-9A-F]{6})(?:;fill-opacity:\\6)?'/>"
    part <- regmatches(x, gregexpr("<[^>]*>[^<]*", x))[[1]]; m <- regmatches(part, regexec(one, part, perl = TRUE)); out <- character(); last <- ""
    for (i in seq_along(part)) {
      k <- m[[i]]; if (!length(k) || nzchar(k[6]) && k[6] != k[8]) { out <- c(out, part[i]); last <- ""; next }
      style <- paste0("stroke-width:", 2 * as.numeric(k[4]) + as.numeric(k[5]), ";stroke:", k[8]); d <- paste0("M", k[2], " ", k[3], "h0")
      if (style == last) out[length(out)] <- sub("(<path d='[^']*)'", paste0("\\1", d, "'"), out[length(out)]) else out <- c(out, paste0("<path d='", d, "' style='", style, "'/>")); last <- style
    }
    paste(out, collapse = "")
  }
  list(slow = TRUE, format = 2, na = "NA", logical = as.character, sep = " |>", arg = ",", whole = function(p) engines$R$whole(p), args = engines$R$args,
    run = function(card, lines) {
      env <- tables_of(unlist(card$setup)); e <- parse(text = as.character(lines)); if (length(e) != 1) stop("the code must be one expression (one pipeline), not ", length(e))
      said <- NULL; v <- withCallingHandlers(eval(e[[1]], env), warning = function(w) { if (inherits(w, "lifecycle_warning_deprecated") && grepl("likely used in the", conditionMessage(w), fixed = TRUE)) invokeRestart("muffleWarning")  # an old function inside a package, said once a session: not the card's doing
        if (is.null(said)) said <<- sub("^! ", "", sub("\\s*\\n.*$", "", sub("(?s)^.*Caused by warning[^\\n]*\\n", "", cli::ansi_strip(conditionMessage(w)), perl = TRUE))); invokeRestart("muffleWarning") })   # dplyr puts the real one below its own
      if (!is.null(said)) attr(v, "says") <- said; v
    },
    show = function(v) if (inherits(v, "ggplot")) list(svg = dots(engines$ggplot2$draw(v, 190))) else if (inherits(v, "ptblank_agent") && length(v$time_start)) table_of(asked(v)) else list(words =
      if (inherits(v, "recipe")) if (!length(v$steps)) "a recipe without steps" else paste0("a recipe with ", n_of(length(v$steps), "step"), if (all(vapply(v$steps, `[[`, NA, "trained"))) ", trained" else ", not trained yet")
      else if (inherits(v, "workflow")) if (v$trained) "a workflow, fitted: the recipe and the model" else "a workflow, not fitted yet: the recipe and the model"
      else if (inherits(v, "model_fit") || inherits(v, "lm")) "a fitted model"
      else if (inherits(v, "merMod")) "a fitted mixed model"
      else if (inherits(v, "earth")) "a fitted MARS model"
      else if (inherits(v, "cluster_spec")) "clusters, not fitted yet"
      else if (inherits(v, "cluster_fit")) "fitted clusters"
      else if (inherits(v, "ptblank_agent")) if (nrow(v$validation_set)) paste0("a plan with ", n_of(nrow(v$validation_set), "check"), ", not run yet") else "a plan without checks"
      else if (inherits(v, "htest")) "the result of a test"
      else if (inherits(v, "power.htest")) "the size of a test"
      else if (inherits(v, "rsplit")) paste("a split:", n_of(nrow(rsample::training(v)), "row"), "to train,", n_of(nrow(rsample::testing(v)), "row"), "to test")
      else stop("the result is not a table")),
    start = function(dir) {
      options(cli.width = 1000, device = function(...) grDevices::pdf(NULL))                                              # cli breaks no line of a warning then
      if (!"ggplot2" %in% unlist(pack$packages)) return()
      # A pack with curves: a picture may be a result too, drawn as in the ggplot2 packs. curve_of() is for `look`: the rows, and what the model says from `from` to `to`; the other columns stand at their mean.
      old <- options("lifecycle_verbosity"); engines$ggplot2$start(dir); options(old)
      assign("curve_of", function(m, d, x, y, by = NULL, from = min(d[[x]]), to = max(d[[x]]), point = 1.2) {
        grid <- expand_grid(!!x := seq(from, to, length.out = 100), !!!if (length(by)) setNames(list(unique(d[[by]])), by)); for (n in setdiff(names(d), c(names(grid), y))) grid[[n]] <- if (is.numeric(d[[n]])) mean(d[[n]]) else d[[n]][1]
        grid[[y]] <- as.numeric(predict(m, newdata = grid, type = "response")); a <- if (length(by)) aes(.data[[x]], .data[[y]], colour = .data[[by]]) else aes(.data[[x]], .data[[y]])
        ggplot(d, a) + (if (length(by)) geom_point(size = point) else geom_point(size = point, colour = "grey60")) + (if (length(by)) geom_line(data = grid, linewidth = 1.2) else geom_line(data = grid, linewidth = 1.2, colour = "#2A78D6")) + labs(x = x, y = y, colour = by)
      }, globalenv())
    },
    unfinished = "At least one step has not been trained|Must select at least one item|argument \"(truth|estimate)\" is missing|for 'select' applied to an object of class .*model_fit",
    plain = function(m) {
      m <- sub("^(\u2716|\u2139|[x!*i]) ", "", cli::ansi_strip(m)); if (!is.na(x <- has(m, "required column is missing from `new_data`: ([A-Za-z_.]+)"))) return(paste("the new rows have no column", x))
      if (!is.na(x <- has(m, "no applicable method for '([^']+)'"))) return(paste0(x, "() does not take ", kind(sub("^.* of class ", "", m))))
      if (grepl("^No method for objects of class", m)) return(paste("this function does not take", kind(m)))
      sub(" a a ", " a ", engines$R$plain(m), fixed = TRUE)
    })
})

# DuckDB. The tables are made in R and copied; one thread, so that rows without an ORDER BY come in the same order each time.
engines$SQL <- local({
  open <- list()
  list(format = 2, na = "NULL", logical = function(x) tolower(as.character(x)), sep = "", arg = "", whole = balanced, args = identity,
    begin = function(first, last) c(first, last),
    run = function(card, lines) {
      k <- paste(unlist(card$setup), collapse = "\n")
      if (is.null(open[[k]])) {
        con <- DBI::dbConnect(duckdb::duckdb(shared_home = FALSE)); DBI::dbExecute(con, "SET threads = 1"); env <- tables_of(unlist(card$setup))
        for (n in ls(env)) DBI::dbWriteTable(con, n, as.data.frame(get(n, env)))
        open[[k]] <<- con
      }
      in_order(card, as_tibble(DBI::dbGetQuery(open[[k]], paste(lines, collapse = "\n"))))
    },
    show = function(v) stop("the result is not a table"),
    plain = function(m) {
      m <- sub("^[A-Za-z ]*Error: ", "", m)
      if (grepl("RANGE frames must have only one ORDER BY", m)) return("RANGE needs one ORDER BY")
      if (grepl("WHERE clause cannot contain window functions", m)) return("WHERE comes before the window functions and cannot use one")
      if (!is.na(x <- has(m, 'syntax error at or near "([^"]+)"'))) return(paste(x, "cannot stand here"))
      if (!is.na(x <- has(m, 'column "([^"]+)" must appear in the GROUP BY'))) return(paste(x, "is neither grouped nor summed up"))
      if (!is.na(x <- has(m, "No function matches the given name and argument types '([a-z_]+)[(]VARCHAR[)]'"))) return(paste0(x, "() does not take a text"))
      if (!is.na(x <- has(m, 'Referenced column "([^"]+)" not found'))) return(paste("there is no column", x))
      in_words(m)
    })
})

# DAX. Only the engine inside Power BI runs it, and that needs Windows. So every model and every query stands in results.json beside the cards, with what
# it gave; dax.ps1 fills the file on GitHub's Windows machine and checks it there again. A query without a result is added to the file and the pack refused.
# A card has `relations` (from: the table whose filter goes to the other one), `measures` that are given, and the `visual` that shows the measure:
# by = columns, show = other measures beside it, slicer = filter tables. Its code is one measure, "Name = …"; code that begins with EVALUATE is a query.
engines$DAX <- local({
  file <- NULL; box <- list(models = list(), queries = list()); at <- list(); new <- 0; used <- character()
  key <- function(m, q) paste(m, q); half <- function(x) regmatches(x, regexec("^(.*)\\[(.*)\\]$", x))[[1]][2:3]
  kind <- function(x) if (inherits(x, "Date")) "DATETIME" else if (is.character(x)) "STRING" else if (is.logical(x)) "BOOLEAN" else if (all(x == round(x), na.rm = TRUE)) "INTEGER" else "DOUBLE"
  constant <- function(x) ifelse(is.na(x), "BLANK()", if (is.character(x) || inherits(x, "Date")) paste0('"', x, '"') else toupper(as.character(x)))
  type <- c(DATETIME = "dateTime", STRING = "string", BOOLEAN = "boolean", INTEGER = "int64", DOUBLE = "double")
  a_table <- function(n, d, day = NULL) {               # day: the column by which the table is marked as a date table
    k <- vapply(d, kind, ""); rows <- do.call(paste, c(lapply(d, constant), sep = ", "))
    c(list(name = n), if (!is.null(day)) list(dataCategory = "Time"), list(columns = lapply(names(d), function(x) c(if (identical(x, day)) list(isKey = TRUE), list(type = "calculatedTableColumn", name = x, dataType = type[[k[[x]]]], isNameInferred = TRUE, isDataTypeInferred = TRUE, sourceColumn = paste0("[", x, "]")))),
      partitions = list(list(name = n, mode = "import", source = list(type = "calculated", expression = paste0("DATATABLE(", paste0('"', names(d), '", ', k, collapse = ", "), ", {", paste0("{", rows, "}", collapse = ", "), "})"))))))
  }
  a_relation <- function(r, i) { a <- half(r$from); b <- half(r$to); c(list(name = paste0("r", i), fromTable = b[1], fromColumn = b[2], toTable = a[1], toColumn = a[2]),
    if (isTRUE(r$many)) list(toCardinality = "many"), list(crossFilteringBehavior = if (isTRUE(r$both)) "bothDirections" else "oneDirection"), if (identical(r$active, FALSE)) list(isActive = FALSE)) }
  model <- function(card) {
    env <- tables_of(unlist(card$setup)); n <- sort(ls(env), method = "radix")
    m <- list(culture = "en-US", defaultPowerBIDataSourceVersion = "powerBI_V3", tables = lapply(n, function(x) a_table(x, get(x, env), if (length(card$marked) && half(card$marked)[1] == x) half(card$marked)[2])))
    if (length(card$relations)) m$relationships <- Map(a_relation, card$relations, seq_along(card$relations), USE.NAMES = FALSE)
    as.character(jsonlite::toJSON(m, auto_unbox = TRUE))
  }
  query <- function(card, lines) {
    if (grepl("^(EVALUATE|DEFINE)\\b", lines[1])) return(paste(lines, collapse = "\n"))
    v <- card$visual; home <- half(c(unlist(v$by), "Sales[x]")[1])[1]; shown <- c(unlist(v$show), sub("\\s*=.*", "", lines[1]))
    values <- paste0('"', shown, '", [', shown, "]", collapse = ", "); by <- paste(unlist(v$by), collapse = ", ")
    # What a table in a report asks for: a row for each value, and the total.
    paste(c("DEFINE", unlist(lapply(c(card$measures, list(lines)), function(m) { m <- unlist(m); m[1] <- paste0("MEASURE ", home, "[", sub("(\\s*=)", "]\\1", m[1])); m })), "EVALUATE",
      if (nzchar(by)) c(paste0("SUMMARIZECOLUMNS(ROLLUPADDISSUBTOTAL(", if (length(v$by) > 1) paste0("ROLLUPGROUP(", by, ")") else by, ', "total"), ', paste0(unlist(v$slicer), ", ", recycle0 = TRUE, collapse = ""), values, ")"), paste0("ORDER BY [total], ", by))
      else if (length(v$slicer)) paste0("SUMMARIZECOLUMNS(", paste0(unlist(v$slicer), ", ", collapse = ""), values, ")") else paste0("ROW(", values, ")")), collapse = "\n")
  }
  column <- function(v) { v <- lapply(v, function(x) if (is.null(x)) NA else x); w <- unlist(v); if (is.character(w) && all(is.na(w) | grepl("^\\d{4}-\\d\\d-\\d\\d$", w)) && any(!is.na(w))) as.Date(w) else if (all(is.na(w))) as.numeric(w) else w }
  list(format = 2, na = "blank", logical = function(x) ifelse(x, "True", "False"), date = "%-d %b", sep = "", arg = ",", whole = balanced, args = identity,
    begin = function(first, last) { n <- length(first); first[n] <- sub(",\\s*$", "", first[n]); c(first, last) },
    # What stands above the measure: the relationships, 1 and * at their ends and the arrow in the direction of the filter, and the measures that are given.
    # A date table is too long for a phone: a line says which days it has.
    calendar = function(name, d) if (nrow(d) > 10 && inherits(d[[1]], "Date") && all(diff(d[[1]]) == 1)) paste0(name, ": ", paste(names(d), collapse = ", "), "; a row for every day, ", paste(format(range(d[[1]]), "%-d %B %Y"), collapse = " to ")),
    about = function(card, days) Filter(length, list(
      model = c(as.list(days), if (length(card$marked)) list(paste0(half(card$marked)[1], " is marked as a date table, by ", half(card$marked)[2])), lapply(card$relations, function(r) { a <- half(r$from); b <- half(r$to); paste0(a[1], if (isTRUE(r$many)) " * " else " 1 ", if (isTRUE(r$both)) "\u2194" else "\u2192", " * ", b[1], ", by ", if (a[2] == b[2]) a[2] else paste0(a[2], " = ", b[2]), if (identical(r$active, FALSE)) ", not active") })),
      given = as.list(unlist(card$measures)))),
    start = function(dir) {
      file <<- file.path(dir, "results.json"); if (!file.exists(file)) return()
      box <<- jsonlite::fromJSON(file, simplifyVector = FALSE); text <- sub(",$", "", grep('^\\{"model":', readLines(file, encoding = "UTF-8"), value = TRUE))
      for (i in seq_along(box$queries)) { q <- box$queries[[i]]; if (length(text) == length(box$queries)) q$text <- text[i]; box$queries[[i]] <<- q; at[[key(q$model, q$dax)]] <<- q }
    },
    run = function(card, lines) {
      m <- model(card); id <- paste0("m", substr(tools::md5sum(bytes = charToRaw(m)), 1, 8)); q <- query(card, lines); r <- at[[key(id, q)]]; used <<- c(used, key(id, q))
      if (is.null(r)) { box$models[[id]] <<- m; r <- list(model = id, dax = q, new = (new <<- new + 1)); box$queries <<- c(box$queries, list(r[1:2])); at[[key(id, q)]] <<- r }
      if (is.null(r$cols) && is.null(r$stop)) return(tibble(new = r$new %||% (new <<- new + 1)))
      if (!is.null(r$stop)) stop(r$stop)
      d <- as_tibble(setNames(lapply(seq_along(r$cols), function(j) column(lapply(r$rows, `[[`, j))), sub("^.*\\[(.*)\\]$", "\\1", unlist(r$cols))))
      if ("total" %in% names(d)) { for (b in unlist(card$visual$by)) d[[half(b)[2]]] <- ifelse(d$total, if (b == card$visual$by[[1]]) "Total" else "", unname(fmt(d[[half(b)[2]]]))); d$total <- NULL }
      d
    },
    show = function(v) stop("the result is not a table"), unfinished = "^(Query \\([0-9, ]+\\) )?Too few arguments were passed",
    end = function(good) {                          # good: every card ran, so a query that was not asked for is one that no card has any more
      old <- if (good) !vapply(box$queries, function(q) key(q$model, q$dax) %in% used, NA); if (!new && !any(old)) return(NULL)
      if (any(old)) { box$queries <<- box$queries[!old]; box$models <<- box$models[names(box$models) %in% vapply(box$queries, `[[`, "", "model")] }
      save_results(box, file)
      if (new) paste(new, "queries have no result yet. They are now in", file, "- cards/dax.sh gets the results") else paste(sum(old), "results are used by no card any more. They are no longer in", file, "- run it again")
    },
    plain = function(m) {
      m <- sub("^Query \\([0-9, ]+\\) ", "", m); m <- sub("^Calculation error in measure '[^']*'\\[[^]]*\\]: ", "", m)
      if (grepl("^A function '[^']+' has been used in a True/False expression", m)) return("a filter with = or > cannot use a measure")
      if (grepl("^The True/False expression does not specify a column", m)) return("a filter with = or > needs a column")
      if (grepl("^The expression refers to multiple columns", m)) return("a table stands where a number is needed")
      if (!is.na(x <- has(m, "^The ([A-Z]+) function expects a table expression for argument '1'"))) return(paste(x, "needs a table first, not a number"))
      if (!is.na(x <- has(m, "^The function ([A-Z]+) cannot work with values of type String"))) return(paste(x, "cannot add up texts"))
      if (!is.na(x <- has(m, "^Function ([A-Z]+) expects a fully qualified column reference as argument number 2"))) return(paste(x, "needs a column after the values"))
      if (!is.na(x <- has(m, "^The syntax for '([^']+)' is incorrect"))) return(paste(x, "cannot stand here"))
      in_words(m)
    })
})
# One line for each model and each query, so that a change is easy to read. What Power BI wrote stays as it is (text), to the last digit.
save_results <- function(box, file) {
  one <- function(x) as.character(jsonlite::toJSON(x, auto_unbox = TRUE, null = "null", digits = 15))
  writeLines(c('{"models":{', paste0(vapply(names(box$models), function(n) paste0(one(n), ":", one(box$models[[n]])), ""), c(rep(",", max(0, length(box$models) - 1)), "")), '},"queries":[',
    paste0(vapply(box$queries, function(q) if (is.null(q$text)) one(q) else q$text, ""), c(rep(",", max(0, length(box$queries) - 1)), "")), "]}"), file, useBytes = TRUE)
}
