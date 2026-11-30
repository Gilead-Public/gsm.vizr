# Getting started with gsm.vizr

``` r

library(gsm.vizr)
```

## What this package owns

Three layers, with one owner each. **gsm.viz** is the JavaScript
library: it decides how a bar chart looks and behaves, and its
documentation is the source of truth for every spec key. **gsm.vizr** is
this package: it vendors one copy of the gsm.viz bundle, owns the
R-to-JavaScript serialization contract, and ships the Shiny, event and
proxy plumbing. **Report packages** — gsm.qtl, gsm.kri, gsm.endpoints
and the rest — build data frames and specs and hand them here.

The wrapper is deliberately thin. R lists map 1:1 onto the JS spec, so
there is no second vocabulary to learn and no translation layer to fall
behind upstream.

## A first chart

[`bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars.md)
takes a data frame and a spec.
[`bars_spec()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars_spec.md)
builds the spec and validates it in R, mirroring gsm.viz’s own
`validateSpec.js` — so a malformed spec fails here, with the same
message, instead of silently in a browser.

``` r

dfSites <- data.frame(
  site = rep(c("S-001", "S-002", "S-003"), times = c(5, 3, 2)),
  flag = rep(c("2", "1", "2", "1", "0"), times = 2)
)

bars(dfSites, bars_spec(x = "site", fill = "flag"))
```

Aesthetics nest under `mapping`; everything else is a top-level spec
key:

``` r

str(bars_spec(x = "invid", y = "n", fill = "flag", stat = "identity"))
#> List of 5
#>  $ mapping    :List of 3
#>   ..$ x   : chr "invid"
#>   ..$ y   : chr "n"
#>   ..$ fill: chr "flag"
#>  $ orientation: chr "vertical"
#>  $ position   : chr "stack"
#>  $ stat       : chr "identity"
#>  $ interactive: logi TRUE
```

### Factors carry order

Category and stack order come from factor levels automatically, so
`forcats` verbs travel to the browser without a second ordering
argument:

``` r

dfOrdered <- data.frame(
  site = factor(c("S-001", "S-002"), levels = c("S-002", "S-001")),
  flag = factor(c("2", "1"), levels = c("2", "1", "0"))
)
spec <- bars_spec(x = "site", fill = "flag")
# scales$x$order and scales$fill$order are filled in from the levels at render.
bars(dfOrdered, spec)
```

An order you set yourself always wins.

## Escaping to JavaScript

Prefer the JSON-safe options — `tooltip$format`, label format strings —
where they suffice. When a slot genuinely needs a function,
[`js_hook()`](https://gilead-public.github.io/gsm.vizr/dev/reference/js_hook.md)
marks it:

``` r

bars(
  dfSites,
  bars_spec(
    x = "site", fill = "flag",
    tooltip = list(formatter = js_hook(
      "function (value, context, details) { return 'Subjects: ' + value; }"
    ))
  )
)
```

Hooks are revived in the browser on an allowlist only:
`tooltip$formatter`, `callbacks$onClick`, `callbacks$onHover`,
`callbacks$onSelect`, the two annotation label formatters, and
`scales$x$order`. A
[`js_hook()`](https://gilead-public.github.io/gsm.vizr/dev/reference/js_hook.md)
anywhere else is an R error naming where it was found, rather than a
string quietly serialized where a function was expected.

`scales$x$order` is the one hook that only
[`facet_bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/facet_bars.md)
can use: facetBars calls it per facet as `order(facetValue, facetData)`,
while plain
[`bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars.md)
expects an array there.

## Events and Shiny

Every chart dispatches a bubbling `gsm-viz-select` DOM event on click
and selection. In Shiny,
[`barsOutput()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars-shiny.md)
and
[`renderBars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars-shiny.md)
expose the same details as `input$<id>_click` and `input$<id>_select`,
and
[`bars_proxy()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars_proxy.md)
updates a rendered chart in place. Static reports reach the same
functions through `chart.helpers` on the rendered element.

The [Events and
Shiny](https://gilead-public.github.io/gsm.vizr/articles/shiny.html)
article covers the event fields, a minimal Shiny app, the proxy verbs
and driving a chart without Shiny.

## For package authors

If your package ships its own custom widget and needs `window.gsmViz`,
declare the shared dependency instead of vendoring a second copy of the
bundle:

``` r

dep <- html_dependency_gsm_viz()
c(name = dep$name, version = dep$version)
#>     name  version 
#> "gsmViz"  "2.4.1"
```

Attach it to your widget’s tags with
[`htmltools::attachDependencies()`](https://rstudio.github.io/htmltools/reference/htmlDependencies.html).
One vendored bundle then serves every consumer, and upgrading it is one
change in one place.

## Sizing

Two independent knobs, often confused:

- `minHeight` (default 500px) is a **floor**, applied as a CSS minimum
  so a chart cannot collapse.
- `theme$pxPerCategory` (upstream default 30) is the **growth rate**
  under `theme$dynamicSizing`: height scales with the category count.

They compose — set both to reproduce a caller’s own sizing curve. A
report that sized figures at 25px per site with a 500px minimum is:

``` r

bars_spec(
  x = "invid", y = "n", stat = "identity", orientation = "horizontal",
  theme = list(dynamicSizing = TRUE, pxPerCategory = 25)
)
```
