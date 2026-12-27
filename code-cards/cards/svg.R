# The picture that R writes (svglite), made about three times smaller: what a browser knows by itself is left out, numbers have one decimal,
# and lines of the same kind that follow each other are one path. Texts stay as they are. Used by the ggplot2 engine in engines.R.
small_svg <- function(x) {
  x <- gsub("\\s*\\n\\s*", "", x)
  each <- function(x, pattern, f) { m <- gregexpr(pattern, x, perl = TRUE); regmatches(x, m) <- list(f(regmatches(x, m)[[1]])); x }
  size <- regmatches(x, regexec("viewBox='0 0 ([0-9.]+) ([0-9.]+)'", x))[[1]][2:3]
  head <- paste0("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ", as.numeric(size[1]), " ", as.numeric(size[2]), "'><style>text{font:15px sans-serif;fill:#000000;white-space:pre}",
    "g text:not([style]){paint-order:stroke;stroke:#EBEBEB;stroke-width:3px;stroke-linejoin:round}",   # a label on a bar can be read on every colour, in both themes
    "rect,line,polyline,polygon,path,circle{fill:none;stroke:#000000;stroke-linecap:round;stroke-linejoin:round}</style>")
  x <- sub("^.*?</style></defs><rect[^>]*/>", "", x, perl = TRUE); x <- sub("</g></svg>$", "", x)
  # The parts of the picture outside a panel are cut off. The first cut is the whole picture and takes nothing away.
  ids <- sub("<clipPath id='([^']+)'>", "\\1", regmatches(x, gregexpr("<clipPath id='[^']+'>", x))[[1]])
  for (i in seq_along(ids)) x <- gsub(ids[i], paste0("c", i), x, fixed = TRUE)
  x <- sub("<defs><clipPath id='c1'>.*?</defs>", "", x, perl = TRUE); x <- gsub("<g clip-path='url[(]#c1[)]'>(.*?)</g>", "\\1", x, perl = TRUE)
  x <- each(x, "<[^>]*>", function(tag) {
    tag <- gsub(" textLength='[^']*'| lengthAdjust='[^']*'| xml:space='[^']*'| ?font-family: \"(card|sans)\";| ?font-size: 15.00px;", "", tag, perl = TRUE)
    tag <- gsub("(stroke-width: [0-9.]+; )?stroke: none;( stroke-linecap: butt;)?( stroke-linejoin: miter;)?", "stroke: none;", tag)
    tag <- vapply(tag, each, "", "(?<![#A-Za-z0-9.])-?[0-9]+\\.[0-9]+", function(n) sub("^-0$", "0", vapply(round(as.numeric(n), 1), format, "")), USE.NAMES = FALSE)
    gsub(" (/?>|')", "\\1", gsub(" style=''", "", gsub(";?'", "'", gsub("([;:]) ", "\\1", tag))))
  })
  x <- gsub(")rotate", ") rotate", gsub(") rotate(-90)", ")rotate(-90)", x, fixed = TRUE), fixed = TRUE)
  part <- regmatches(x, gregexpr("<[^>]*>[^<]*", x))[[1]]; two <- "^<polyline points='([-0-9.]+),([-0-9.]+) ([-0-9.]+),([-0-9.]+)'(.*)/>$"; out <- character(); last <- ""
  for (p in part) {
    m <- regmatches(p, regexec(two, p))[[1]]; if (!length(m)) { out <- c(out, p); last <- ""; next }
    d <- paste0("M", m[2], " ", m[3], if (m[3] == m[5]) paste0("H", m[4]) else if (m[2] == m[4]) paste0("V", m[5]) else paste0("L", m[4], " ", m[5]))
    if (nzchar(last) && m[6] == last && !grepl("opacity", last)) out[length(out)] <- sub("(<path d='[^']*)'", paste0("\\1", d, "'"), out[length(out)]) else out <- c(out, paste0("<path d='", d, "'", m[6], "/>"))
    last <- m[6]
  }
  paste0(head, gsub(" xlink:href=", " href=", paste(out, collapse = ""), fixed = TRUE), "</svg>")   # the bar of a colour scale is a small PNG inside the picture
}
