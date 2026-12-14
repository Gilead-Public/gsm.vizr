# HTML dependency for the KRI cell marks script

For custom widgets that draw a group overview table: declare this
dependency to load the action marks and score points used by
[`Widget_GroupOverview()`](https://gilead-public.github.io/gsm.vizr/dev/reference/Widget_GroupOverview.md).
Loading it defines the global `gsmKriCellMarks`. Name and version match
the widget's own entry, so a page with both loads the script once.

## Usage

``` r
html_dependency_kri_cell_marks()
```

## Value

An
[`htmltools::htmlDependency()`](https://rstudio.github.io/htmltools/reference/htmlDependency.html).
