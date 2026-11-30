# Events and Shiny

This article covers how a gsm.vizr chart talks back to its host page:
the DOM event every chart dispatches, the Shiny bindings and proxy verbs
built on it, and how a static report reaches the same functions without
a Shiny session. None of the code here runs when the site is built,
because it needs a browser or a running Shiny app.

## The event contract

Every chart dispatches a bubbling `gsm-viz-select` DOM event, so a
report can listen once at the document level rather than wiring each
chart:

``` js
document.addEventListener('gsm-viz-select', function (e) {
  console.log(e.detail);
});
```

Two detail shapes:

| field       | click                      | select                 |
|-------------|----------------------------|------------------------|
| `type`      | `"click"`                  | `"select"`             |
| `chartId`   | the widget id              | the widget id          |
| `facet`     | facet value, or `null`     | facet value, or `null` |
| `category`  | clicked category           | —                      |
| `fill`      | clicked segment, or `null` | —                      |
| `datum`     | contributing row(s)        | —                      |
| `selection` | —                          | `{type, values}`       |
| `metadata`  | your `metadata` list       | your `metadata` list   |

`facet` carries the facet value on a
[`facet_bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/facet_bars.md)
chart and is `null` otherwise. User hooks supplied through `callbacks`
receive upstream’s full argument list — `(point, event)` on a plain
chart, `(point, facetValue, event)` on a faceted one.

### `datum` changes shape with `stat`

This is the one field that is not a fixed type, and it is worth reading
twice. gsm.viz sets it to **the single contributing row** under
`stat = "identity"`, and to **the array of aggregated rows** under
`stat = "count"`. gsm.vizr forwards it unchanged.

So `detail.datum.invid` works on a pre-aggregated chart and silently
yields `undefined` on a counting one, where you need
`detail.datum[0].invid` or a reduction across the array. Branch on the
stat mode you built the chart with.

## Shiny bindings

[`barsOutput()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars-shiny.md)
and
[`renderBars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars-shiny.md)
are the usual htmlwidgets pair. Click and select details also arrive as
`input$<id>_click` and `input$<id>_select`, as lists with the fields in
the table above.

A `metadata$chartId` is ignored under Shiny: the output id is what the
inputs and proxy verbs are keyed on.

### A minimal app

``` r

library(shiny)
library(gsm.vizr)

dfSites <- data.frame(
  site = rep(c("S-001", "S-002", "S-003"), times = c(5, 3, 2)),
  flag = rep(c("2", "1", "2", "1", "0"), times = 2)
)

ui <- fluidPage(
  barsOutput("chart"),
  actionButton("pick", "Select S-001"),
  actionButton("clear", "Clear selection"),
  verbatimTextOutput("clicked")
)

server <- function(input, output, session) {
  output$chart <- renderBars(
    bars(dfSites, bars_spec(x = "site", fill = "flag"))
  )

  output$clicked <- renderPrint({
    req(input$chart_click)
    input$chart_click[c("category", "fill")]
  })

  observeEvent(input$pick, {
    bars_proxy("chart") |> proxy_select_category("S-001")
  })

  observeEvent(input$clear, {
    bars_proxy("chart") |> proxy_clear_selection()
  })
}

shinyApp(ui, server)
```

### Proxy verbs

[`bars_proxy()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars_proxy.md)
updates a rendered chart in place, without re-rendering it:

``` r

observeEvent(input$refresh, {
  bars_proxy("chart") |>
    proxy_update_data(dfNew) |>
    proxy_select_category("S-001")
})
```

Selection verbs are **silent by default**: a server-driven selection
does not echo a select event back to the server, which is what stops an
update loop. Pass `silent = FALSE` when you do want the round trip.

[`proxy_update_data()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars_proxy.md)
without a spec deliberately reuses the browser’s live spec. The chart’s
own controls (the position and category toggles) mutate that spec, so
the browser copy is authoritative — re-pushing a spec cached in R would
quietly undo whatever the user had toggled.

**In 0.1.0 the proxy verbs apply to
[`bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars.md)
widgets only.** A verb aimed at a
[`facet_bars()`](https://gilead-public.github.io/gsm.vizr/dev/reference/facet_bars.md)
widget raises an error naming the widget and the verb, rather than doing
nothing. Fanning verbs across facet panels needs per-panel semantics
that upstream does not yet define — should selecting a category select
it in one panel or all of them? — so guessing was deferred rather than
baked in.

### Legacy KRI widgets

The KRI widgets relocated from gsm.kri have their own output and render
pairs, for example
[`Widget_GroupOverviewOutput()`](https://gilead-public.github.io/gsm.vizr/dev/reference/Widget_GroupOverview-shiny.md)
and
[`renderWidget_GroupOverview()`](https://gilead-public.github.io/gsm.vizr/dev/reference/Widget_GroupOverview-shiny.md).
They follow the standard htmlwidgets pattern but do not support the
proxy verbs.

## Driving a chart without Shiny

[`bars_proxy()`](https://gilead-public.github.io/gsm.vizr/dev/reference/bars_proxy.md)
needs a Shiny session. Plenty of consumers do not have one:
gsm.endpoints’ reports and gsm.kri’s premature-deaths report are plain
`output: html_document`. Their drilldowns reach exactly the same
functions from report JavaScript, through `chart.helpers` on the
rendered element:

``` js
var el = document.getElementById('my-chart-id');
var ch = el.gsmChart;

// Same call the updateData proxy verb makes. Passing the live spec preserves
// whatever the chart's own toggles have changed.
ch.helpers.updateData(ch, rows, ch.data._spec_);

ch.helpers.selectCategory(ch, ['S-001'], undefined, { _silent: true });
ch.helpers.clearSelection(ch, undefined, { _silent: true });
ch.helpers.getSelection(ch);
```

Give the chart a stable id through `metadata` so report JavaScript can
find it:

``` r

bars(dfSites, bars_spec(x = "site", fill = "flag"),
  metadata = list(chartId = "my-chart-id", level = "site")
)
```

`metadata` is echoed back in every event detail, so it is also where
report-level routing keys belong.
