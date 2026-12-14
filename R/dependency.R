#' HTML dependency for the vendored gsm.viz bundle
#'
#' For custom widgets built outside this package: declare this dependency
#' instead of vendoring the bundle again. Loading it defines `window.gsmViz`.
#' @return An [htmltools::htmlDependency()].
#' @export
html_dependency_gsm_viz <- function() {
  htmltools::htmlDependency(
    name = "gsmViz",
    version = "2.4.1",
    src = c(
      file = system.file(
        "htmlwidgets",
        "lib",
        "gsm.viz-2.4.1",
        package = "gsm.vizr"
      )
    ),
    script = "index.js",
    stylesheet = "main.css"
  )
}

#' HTML dependency for the KRI cell marks script
#'
#' For custom widgets that draw a group overview table: declare this
#' dependency to load the action marks and score points used by
#' `Widget_GroupOverview()`. Loading it defines the global `gsmKriCellMarks`. Name
#' and version match the widget's own entry, so a page with both loads the
#' script once.
#' @return An [htmltools::htmlDependency()].
#' @export
html_dependency_kri_cell_marks <- function() {
  htmltools::htmlDependency(
    name = "kriCellMarks",
    version = "1.0.0",
    src = c(file = system.file("htmlwidgets", "lib", package = "gsm.vizr")),
    script = "kriCellMarks.js",
    all_files = FALSE
  )
}
