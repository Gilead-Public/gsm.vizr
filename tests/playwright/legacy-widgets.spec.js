const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const fixture = (name) => 'file://' + path.resolve(__dirname, 'fixture', name);
const ISOLATED = fixture('legacy-widgets.html');
const GALLERY = fixture('gallery.html');

test('GroupOverview score rows do not change flag counts', async ({ page }) => {
  await page.addScriptTag({ path: path.resolve(__dirname,
    '../../inst/htmlwidgets/lib/gsm.viz-2.4.1/index.js') });
  const tables = await page.evaluate(() => {
    const render = (scoreFlag) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      gsmViz.default.groupOverview(host, [
        { GroupID: '1001', GroupLevel: 'Site', MetricID: 'kri', Metric: 1, Score: 2, Flag: 2 },
        { GroupID: '1001', GroupLevel: 'Site', MetricID: 'srs', Metric: 100, Score: 100, Flag: scoreFlag },
        { GroupID: '1001', GroupLevel: 'Site', MetricID: 'adjusted', Metric: 50, Score: 50, Flag: scoreFlag }
      ].map((row) => ({ StudyID: 'EXAMPLE', SnapshotDate: '2026-11-04',
        Numerator: 1, Denominator: 1, ...row })), {
        GroupLevel: 'Site', SiteRiskScoreMetricID: 'srs',
        ComparisonRiskScoreMetricID: 'adjusted'
      }, [{ GroupID: '1001', GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: 'Example' }],
      [{ MetricID: 'kri', Metric: 'KRI', Abbreviation: 'KRI', GroupLevel: 'Site', Priority: 1,
        Numerator: 'Events', Denominator: 'Participants', Score: 'Score', Threshold: '1,2' }]);
      return [...host.querySelectorAll('tbody td')].map((cell) => cell.textContent);
    };
    return [render(null), render(2), render(1), render(0)];
  });
  tables.slice(1).forEach((table) => expect(table).toEqual(tables[0]));
});

test('GroupOverview rounds fractional comparison risk scores like Risk Score', async ({ page }) => {
  await page.addScriptTag({ path: path.resolve(__dirname,
    '../../inst/htmlwidgets/lib/gsm.viz-2.4.1/index.js') });
  const text = await page.evaluate(() => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    gsmViz.default.groupOverview(host, [
      { GroupID: '1001', GroupLevel: 'Site', MetricID: 'kri', Metric: 1, Score: 2, Flag: 2 },
      { GroupID: '1001', GroupLevel: 'Site', MetricID: 'srs', Metric: 62.5, Score: 62.5, Flag: null },
      { GroupID: '1001', GroupLevel: 'Site', MetricID: 'adjusted', Metric: 125 / 3, Score: 125 / 3, Flag: null }
    ].map((row) => ({ StudyID: 'EXAMPLE', SnapshotDate: '2026-11-04',
      Numerator: 1, Denominator: 1, ...row })), {
      GroupLevel: 'Site', SiteRiskScoreMetricID: 'srs',
      ComparisonRiskScoreMetricID: 'adjusted'
    }, [{ GroupID: '1001', GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: 'Example' }],
    [{ MetricID: 'kri', Metric: 'KRI', Abbreviation: 'KRI', GroupLevel: 'Site', Priority: 1,
      Numerator: 'Events', Denominator: 'Participants', Score: 'Score', Threshold: '1,2' }]);
    return {
      site: host.querySelector('td.group-overview--siteRiskScore').textContent,
      comparison: host.querySelector('td.group-overview--comparisonRiskScore').textContent
    };
  });
  expect(text).toEqual({ site: '63', comparison: '42' });
});

test('GroupOverview keeps comparison column stable after filtering', async ({ page }) => {
  await page.addScriptTag({ path: path.resolve(__dirname,
    '../../inst/htmlwidgets/lib/gsm.viz-2.4.1/index.js') });
  await page.evaluate(() => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const results = ['1001', '1002'].flatMap((GroupID) => [
      { GroupID, GroupLevel: 'Site', MetricID: 'kri', Metric: 1, Score: 2, Flag: 2 },
      { GroupID, GroupLevel: 'Site', MetricID: 'srs', Metric: 100, Score: 100, Flag: null }
    ]);
    results.push({ GroupID: '1001', GroupLevel: 'Site', MetricID: 'adjusted', Metric: 50, Score: 50, Flag: null });
    const completeResults = results.map((row) => ({ StudyID: 'EXAMPLE', SnapshotDate: '2026-11-04',
      Numerator: 1, Denominator: 1, ...row }));
    const instance = gsmViz.default.groupOverview(host, completeResults, {
      GroupLevel: 'Site', SiteRiskScoreMetricID: 'srs',
      ComparisonRiskScoreMetricID: 'adjusted'
    }, ['1001', '1002'].map((GroupID) => ({
      GroupID, GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: GroupID
    })), [{ MetricID: 'kri', Metric: 'KRI', Abbreviation: 'KRI', GroupLevel: 'Site', Priority: 1,
      Numerator: 'Events', Denominator: 'Participants', Score: 'Score', Threshold: '1,2' }]);
    instance.updateTable(completeResults.filter((row) => row.GroupID === '1002'));
  });
  await expect(page.locator('tbody tr')).toHaveCount(1);
  const columns = await page.locator('thead th').count();
  await expect(page.locator('tbody tr td')).toHaveCount(columns);
  await expect(page.locator('th.group-overview--comparisonRiskScore')).toHaveCount(1);
  await expect(page.locator('td.group-overview--comparisonRiskScore')).toHaveCount(1);
});

// `.group-overview` and `.rbm-viz--example` are the only selectors main.css defines,
// and no other stylesheet on these pages declares them. Reading the CSSOM rather than
// looking for a <link href> is deliberate: the fixtures render self-contained, so every
// stylesheet arrives inlined in a <style> tag with its filename stripped.
const MAIN_CSS_SELECTOR = '.group-overview';

async function mainCssIsLoaded(page) {
  return page.evaluate(
    (selector) =>
      Array.from(document.styleSheets).some((sheet) =>
        Array.from(sheet.cssRules || []).some(
          (rule) => rule.selectorText && rule.selectorText.includes(selector)
        )
      ),
    MAIN_CSS_SELECTOR
  );
}

// Spec R1.1 proof. This page holds the relocated Widget_BarChart and nothing else, so
// every dependency it resolves comes from Widget_BarChart.yaml in gsm.vizr's own tree:
// the binding JS, the YAML-declared control libs, and the gsmViz bundle with main.css.
// The isolation is what makes the stylesheet assertion a guard - htmltools de-duplicates
// dependencies by name+version, so on a page that also carries a bars() chart the gsmViz
// entry from bars.yaml wins and the relocated YAML is never exercised. Deleting
// `stylesheet: 'main.css'` from Widget_BarChart.yaml fails this test and only this test.
test('relocated Widget_BarChart resolves every dependency from gsm.vizr', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ISOLATED);

  // Binding JS and the YAML-declared control libs: a missing one throws or leaves the
  // container chartless.
  await expect(page.locator('#page-legacy-barchart canvas')).toBeVisible();
  const gsmVizLoaded = await page.evaluate(() => typeof window.gsmViz !== 'undefined');
  expect(gsmVizLoaded).toBe(true);

  // The bundle's stylesheet. A missing stylesheet raises no JS error, so nothing above
  // would catch it.
  expect(await mainCssIsLoaded(page)).toBe(true);

  expect(errors).toEqual([]);
});

// `addWidgetControls()` returns `{ widgetControls: null }` when bAddGroupSelect is FALSE,
// and `addOutcomeSelect()` appends into that container unconditionally. Without a guard the
// binding throws a TypeError mid-render, so the canvas never appears and the page reports an
// error. Widget_TimeSeries.js has always guarded this call; Widget_BarChart.js had not.
test('relocated Widget_BarChart renders with bAddGroupSelect = FALSE', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ISOLATED);

  const container = page.locator('#page-legacy-barchart-nocontrols');
  await expect(container.locator('canvas')).toBeVisible();
  // The suppressed controls must genuinely be absent, else the guard is untested.
  await expect(container.locator('.gsm-widget-controls')).toHaveCount(0);

  expect(errors).toEqual([]);
});

// The relocated widget must also survive on a page alongside the bars() family, which is
// how gsm.kri reports compose today. Here the gsmViz bundle is shared rather than
// resolved from the relocated YAML, so this case proves coexistence, not resolution.
test('relocated Widget_BarChart coexists with bars() widgets on one page', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(GALLERY);
  await expect(page.locator('#page-legacy-barchart canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

// Both widgets on this page render the same metric and outcome, so a purely
// data-derived el.id collides. Duplicate DOM ids make getElementById and every
// `#id` selector resolve to whichever came first.
test('two widgets for the same metric keep unique element ids', async ({ page }) => {
  await page.goto(ISOLATED);
  await expect(page.locator('#page-legacy-barchart canvas')).toBeVisible();
  const ids = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[id^="barChart--"]')).map((n) => n.id)
  );
  expect(ids.length).toBe(2);
  expect(new Set(ids).size).toBe(2); // data-derived prefix, unique suffix
  ids.forEach((id) => expect(id).toMatch(/^barChart--Analysis_kri0001_/));
});

test('GroupOverview adds comparison score immediately after Risk Score', async ({ page }) => {
  await page.goto(ISOLATED);

  const overview = page.locator('#page-group-overview-comparison');
  await expect(overview.locator('table.group-overview')).toBeVisible();

  const headers = await overview.locator('th').allInnerTexts();
  const riskIndex = headers.indexOf('Risk Score');
  expect(riskIndex).toBeGreaterThan(-1);
  expect(headers[riskIndex + 1]).toBe('Adjusted Risk Score');

  const firstRow = overview.locator('tbody tr').first();
  const baseline = Number(await firstRow.locator('td').nth(riskIndex).innerText());
  const adjusted = Number(await firstRow.locator('td').nth(riskIndex + 1).innerText());
  expect(Number.isFinite(baseline)).toBe(true);
  expect(Math.abs(adjusted - baseline / 2)).toBeLessThanOrEqual(0.5);
});

test('GroupOverview keeps its original columns when comparison score is absent', async ({ page }) => {
  await page.goto(ISOLATED);

  const overview = page.locator('#page-group-overview-baseline');
  await expect(overview.locator('table.group-overview')).toBeVisible();
  await expect(
    overview.locator('th', { hasText: 'Adjusted Risk Score' })
  ).toHaveCount(0);
});

test('GroupOverview frames the table in a scroll region without a comparison score (#17)', async ({ page }) => {
  await page.goto(ISOLATED);

  const overview = page.locator('#page-group-overview-baseline');
  const frame = overview.getByRole('region', { name: 'Site overview table' });
  await expect(frame).toHaveClass('group-overview--scroll');
  await expect(frame.locator(':scope > table.group-overview')).toBeVisible();
  await expect(overview.locator('.group-overview--scroll')).toHaveCount(1);
});

test('zero flag counts carry a class, also after a sort and a subset change (#17)', async ({ page }) => {
  await page.goto(ISOLATED);
  const overview = page.locator('#page-group-overview-baseline');
  const counts = () => overview.locator('td.group-overview--nRedFlags, td.group-overview--nAmberFlags')
    .evaluateAll((cells) => cells.map((cell) => [cell.textContent.trim(), cell.classList.contains('gsm-count-zero')]));
  const expectTagged = async () => {
    const all = await counts();
    expect(all.length).toBeGreaterThan(0);
    all.forEach(([text, tagged]) => expect(tagged).toBe(text === '0'));
    return all;
  };
  const before = await expectTagged();
  expect(before.some(([text]) => text === '0')).toBe(true);
  expect(before.some(([text]) => text !== '0')).toBe(true);

  const header = overview.locator('th.group-overview--nAmberFlags, th').filter({ hasText: /amber/i }).first();
  await header.click();
  await expectTagged();
  await header.click();
  await expectTagged();

  const select = overview.locator('select').first();
  await select.selectOption({ index: (await select.locator('option').count()) - 1 });
  await expectTagged();
});

test('90-day action marks show the state of the specific site KRI with the points controls (#17)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(ISOLATED);
  const source = fs.readFileSync(path.resolve(
    __dirname, '../../inst/htmlwidgets/lib/addComparisonRiskDetail.js'
  ), 'utf8');
  // The module comes from the widget's own dependency, not from the test.
  expect(await page.evaluate(() => typeof gsmKriCellMarks)).toBe('object');
  await page.evaluate((script) => {
    const host = document.createElement('div');
    host.id = 'action-window-overview';
    document.body.replaceChildren(host);
    const detail = ['1001', '1002'].flatMap((GroupID) => [
      {
        GroupID, MetricID: 'Analysis_kri0001', Flag: GroupID === '1001' ? 1 : 2,
        Weight: 4, WeightMax: 4,
        EffectiveWeight: GroupID === '1001' ? 0 : 4,
        LastActionedDate: '2026-10-15', DaysSinceAction: 20,
        DecisionCoversFinding: GroupID === '1001',
        ActionState: GroupID === '1001' ? 'Closed Action' : 'Awaiting Triage',
        ActionReason: GroupID === '1001' ? 'Recently addressed' : 'Decision coverage unknown',
        ActionAsOfDate: '2026-11-04', ActionWindowDays: 90,
        ActionRiskSignalID: 'RS-older', ActionID: 'ACT-1'
      },
      {
        GroupID, MetricID: 'Analysis_kri0002', Flag: GroupID === '1001' ? 2 : 1,
        Weight: GroupID === '1001' ? 4 : 2, WeightMax: 4,
        EffectiveWeight: GroupID === '1001' ? 4 : 2,
        LastActionedDate: GroupID === '1001' ? '2026-08-05' : '2026-08-06',
        DaysSinceAction: GroupID === '1001' ? 91 : 90,
        DecisionCoversFinding: false, ActionState: 'No Action',
        ActionReason: GroupID === '1001' ? 'Expired' : 'Decision coverage unknown',
        ActionAsOfDate: '2026-11-04', ActionWindowDays: 90
      },
      {
        GroupID, MetricID: 'Analysis_kri0003', Flag: 0,
        Weight: 0, WeightMax: 0, EffectiveWeight: 0,
        LastActionedDate: GroupID === '1001' ? '2026-10-15' : '2026-11-05',
        DaysSinceAction: GroupID === '1001' ? 20 : -1,
        DecisionCoversFinding: false, ActionState: 'Open Action',
        ActionReason: 'Decision coverage unknown', ActionAsOfDate: '2026-11-04', ActionWindowDays: 90,
        LastFlaggedDate: GroupID === '1001' ? '2026-10-15' : null,
        LastFlaggedFlag: GroupID === '1001' ? -2 : null,
        DaysSinceFlag: GroupID === '1001' ? 20 : null
      },
      {
        GroupID, MetricID: 'Analysis_kri0004', Flag: null,
        Weight: 0, WeightMax: 0, EffectiveWeight: 0,
        LastActionedDate: null, DaysSinceAction: null,
        DecisionCoversFinding: false, ActionState: null,
        ActionReason: 'Unknown', ActionAsOfDate: '2026-11-04', ActionWindowDays: 90
      },
      {
        GroupID, MetricID: 'Analysis_kri0005', Flag: -1,
        Weight: 0, WeightMax: 0, EffectiveWeight: 0,
        LastActionedDate: null, DaysSinceAction: null,
        DecisionCoversFinding: false, ActionState: null,
        ActionReason: 'Unknown', ActionAsOfDate: '2026-11-04', ActionWindowDays: 90
      },
      {
        GroupID, MetricID: 'Analysis_kri0006', Flag: 0,
        Weight: 0, WeightMax: 0, EffectiveWeight: 0,
        LastActionedDate: 'NA', DaysSinceAction: null, ActionState: 'Not flagged',
        LastFlaggedDate: '2026-08-06', LastFlaggedFlag: 1, DaysSinceFlag: 90,
        ActionAsOfDate: '2026-11-04', ActionWindowDays: 90
      },
      {
        GroupID, MetricID: 'Analysis_kri0007', Flag: 0,
        Weight: 0, WeightMax: 0, EffectiveWeight: 0,
        LastActionedDate: null, DaysSinceAction: null, ActionState: 'Not recorded',
        LastFlaggedDate: '2026-08-05', LastFlaggedFlag: 2, DaysSinceFlag: 91,
        ActionAsOfDate: '2026-11-04', ActionWindowDays: 90
      }
    ].reverse()).map((row) => ({ StudyID: 'TEST-STUDY', SnapshotDate: '2026-11-04', GroupLevel: 'Site', ...row }));
    const results = detail.map((row) => ({
      ...row, GroupLevel: 'Site', Numerator: 1, Denominator: 2,
      Metric: 0.5, Score: row.Flag
    }));
    ['1001', '1002'].forEach((GroupID) => {
      results.push({ GroupID, GroupLevel: 'Site', MetricID: 'Analysis_srs0001',
        Numerator: GroupID === '1001' ? 8 : 6, Denominator: 8,
        Metric: GroupID === '1001' ? 100 : 75,
        Score: GroupID === '1001' ? 100 : 75, Flag: null });
      results.push({ GroupID, GroupLevel: 'Site', MetricID: 'Analysis_srs0002',
        Numerator: GroupID === '1001' ? 4 : 6, Denominator: 8,
        Metric: GroupID === '1001' ? 50 : 75,
        Score: GroupID === '1001' ? 50 : 75, Flag: null });
    });
    const metrics = [1, 2, 3, 4, 5, 6, 7].map((index) => ({
      MetricID: `Analysis_kri000${index}`, Metric: `KRI ${index}`,
      Abbreviation: `KRI ${index}`, GroupLevel: 'Site', Type: 'Analysis',
      Priority: index, Numerator: 'Events', Denominator: 'Participants',
      Score: 'Score', Threshold: '1,2'
    }));
    const input = {
      dfResults: results, dfMetrics: metrics,
      dfComparisonRiskDetail: detail, strComparisonRiskMetric: 'Analysis_srs0002',
      strComparisonRiskLabel: 'Review Priority Score'
    };
    const instance = gsmViz.default.groupOverview(host, results, {
      GroupLevel: 'Site', SiteRiskScoreMetricID: 'Analysis_srs0001',
      ComparisonRiskScoreMetricID: 'Analysis_srs0002',
      ComparisonRiskScoreLabel: 'Review Priority Score'
    }, ['1001', '1002'].map((GroupID) => ({
      GroupID, GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: GroupID
    })), metrics);
    // Frame the table as Widget_GroupOverview does before attaching the detail.
    const table = host.querySelector('table.group-overview');
    const frame = document.createElement('div');
    frame.className = 'group-overview--scroll';
    frame.style.cssText = 'max-width: 100%; overflow-x: auto;';
    frame.tabIndex = 0;
    frame.setAttribute('role', 'region');
    frame.setAttribute('aria-label', 'Site overview table');
    table.before(frame);
    frame.appendChild(table);
    const attach = new Function(`${script}\nreturn addComparisonRiskDetail;`)();
    window.actionBorderBackgrounds = [...host.querySelectorAll('td.group-overview--metric')]
      .map((cell) => [cell.__data__.GroupID, cell.__data__.MetricID, getComputedStyle(cell).backgroundColor]).sort();
    attach(host, input, instance);
    window.actionWindowRedraw = () => instance.updateTable(results);
  }, source);

  const overview = page.locator('#action-window-overview');
  const values = () => overview.locator('td.group-overview--comparisonRiskScore')
    .evaluateAll((cells) => Object.fromEntries(cells.map((cell) => [cell.__data__.GroupID, cell.textContent])));
  await expect(overview.getByRole('spinbutton', { name: 'Action window (days)' })).toHaveCount(0);
  await expect(overview.getByRole('checkbox')).toHaveCount(0);
  const actions = overview.getByRole('group', { name: 'Actions within 90 days' });
  const points = overview.getByRole('group', { name: 'Points in Review Priority Score' });
  // Both switches start off; this test reads marks and shading, so turn them on.
  await expect(actions.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await expect(points.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await actions.getByRole('button', { name: 'On', exact: true }).click();
  await points.getByRole('button', { name: 'Shading' }).click();
  await expect(overview.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);
  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  await expect(legend).toBeVisible();
  expect((await legend.getByRole('listitem').allTextContents()).slice(0, 4))
    .toEqual(['Closed action', 'Open action', 'No action needed', 'Not addressed in 90 days']);
  await expect(legend.getByRole('listitem').last()).toContainText('Points added to Review Priority Score');
  const actionsOff = actions.getByRole('button', { name: 'Off' });
  expect(await values()).toEqual({ '1001': '50', '1002': '75' });
  // Recent actions keep their state's mark; flagged cells without one, such as
  // the day-91 No Action, are not addressed.
  const expectedMarks = {
    '1001:Analysis_kri0001': 'closed', '1001:Analysis_kri0002': 'unaddressed',
    '1001:Analysis_kri0003': 'open', '1001:Analysis_kri0005': 'unaddressed',
    '1002:Analysis_kri0001': 'open', '1002:Analysis_kri0002': 'none',
    '1002:Analysis_kri0005': 'unaddressed'
  };
  const markedCells = () => overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    Object.fromEntries(cells.filter((cell) => cell.querySelector('svg.gsm-action-mark')).map((cell) => [
      `${cell.__data__.GroupID}:${cell.__data__.MetricID}`,
      cell.querySelector('svg.gsm-action-mark').getAttribute('data-action-state')
    ])));
  expect(await markedCells()).toEqual(expectedMarks);
  await expect(overview.locator('.group-overview--recent-action')).toHaveCount(0);
  await expect(overview.locator('td.group-overview--metric')
    .filter({ has: page.locator('svg.gsm-action-mark[data-action-state="closed"]') }))
    .toHaveAttribute('title', /^Score: 1\nKRI 1: 0\.50\nEvents: 1\nParticipants: 2\nLatest action: Closed Action\. Last addressed: 2026-10-15\. Days ago: 20\.\nExcluded from Review Priority Score \(would add 4 of 8 points\)$/);
  const recentCells = ['1001:Analysis_kri0001', '1001:Analysis_kri0003', '1002:Analysis_kri0001', '1002:Analysis_kri0002'];
  const actionStyles = () => overview.locator('td.group-overview--metric').evaluateAll((cells, keys) =>
    Object.fromEntries(cells
      .map((cell) => [`${cell.__data__.GroupID}:${cell.__data__.MetricID}`, cell])
      .filter(([key]) => keys.includes(key))
      .map(([key, cell]) => [key, {
        mark: cell.querySelector('svg.gsm-action-mark')?.getAttribute('data-action-state'),
        hover: cell.title.split('\n').find((line) => line.startsWith('Latest action')),
        accessible: cell.getAttribute('aria-description') }])), recentCells);
  const expectedActionStyles = {
    '1001:Analysis_kri0001': { mark: 'closed',
      hover: 'Latest action: Closed Action. Last addressed: 2026-10-15. Days ago: 20.',
      accessible: 'Latest action: Closed Action. Last addressed: 2026-10-15. Days ago: 20.' },
    '1001:Analysis_kri0003': { mark: 'open',
      hover: 'Latest action: Open Action. Last addressed: 2026-10-15. Days ago: 20.',
      accessible: 'Latest action: Open Action. Last addressed: 2026-10-15. Days ago: 20.' },
    '1002:Analysis_kri0001': { mark: 'open',
      hover: 'Latest action: Awaiting Triage. Last addressed: 2026-10-15. Days ago: 20.',
      accessible: 'Latest action: Awaiting Triage. Last addressed: 2026-10-15. Days ago: 20.' },
    '1002:Analysis_kri0002': { mark: 'none',
      hover: 'Latest action: No Action. Last addressed: 2026-08-06. Days ago: 90.',
      accessible: 'Latest action: No Action. Last addressed: 2026-08-06. Days ago: 90.' }
  };
  expect(await actionStyles()).toEqual(expectedActionStyles);
  // Marks replace the old cell tint, so no cell background changes.
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.map((cell) => [cell.__data__.GroupID, cell.__data__.MetricID, getComputedStyle(cell).backgroundColor]).sort()
  )).toEqual(await page.evaluate(() => window.actionBorderBackgrounds));
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.every((cell) => !cell.__data__.tooltipContent || cell.title.startsWith(cell.__data__.tooltipContent))
  )).toBe(true);
  const flags = () => overview.locator('td.group-overview--metric')
    .evaluateAll((cells) => cells.map((cell) => [cell.__data__.GroupID, cell.__data__.MetricID, cell.__data__.Flag]).sort());
  const originalFlags = await flags();
  const baseline = await overview.locator('td.group-overview--siteRiskScore').allTextContents();
  await overview.locator('td.group-overview--comparisonRiskScore').first().click();
  await expect(overview.locator('.group-overview--comparison-detail')).toContainText('2026-10-15');
  expect(await overview.locator('.group-overview--comparison-detail [role="row"]').evaluateAll((rows) =>
    rows.map((row) => row.dataset.metricId)
  )).toEqual(['Analysis_kri0003', 'Analysis_kri0001', 'Analysis_kri0002', 'Analysis_kri0005', 'Analysis_kri0006']);
  await expect(overview.locator('.group-overview--comparison-detail [data-metric-id="Analysis_kri0003"] [role="cell"]').nth(1))
    .toHaveText('-2');
  await expect(overview.locator('.group-overview--comparison-detail [data-metric-id="Analysis_kri0006"] [role="cell"]').nth(2))
    .toHaveText('Not recorded');
  expect(await overview.locator('.group-overview--comparison-detail [role="columnheader"]').allTextContents())
    .toEqual(['KRI', 'Flag', 'Action state', 'Last Addressed', 'Days Ago', 'Counted']);
  expect(await overview.locator('.group-overview--comparison-detail [role="row"]').evaluateAll((rows) =>
    rows.every((row) => row.children.length === 6)
  )).toBe(true);
  expect(await overview.locator('.group-overview--comparison-detail [role="row"]').evaluateAll((rows) =>
    rows.every((row) => {
      const values = [...row.children].map((cell) => cell.textContent);
      const cell = [...row.closest('tbody').querySelectorAll('td.group-overview--metric')].find((candidate) =>
        candidate.__data__.GroupID === '1001' && candidate.__data__.MetricID === row.dataset.metricId);
      return cell && cell.title.split('\n').find((line) => line.startsWith('Latest action')) === `Latest action: ${values[2]}. Last addressed: ${values[3]}. Days ago: ${values[4]}.`;
    })
  )).toBe(true);
  await expect(overview.locator('td.group-overview--metric')).toHaveCount(14);
  const detailText = await overview.locator('.group-overview--comparison-detail').innerText();
  await actionsOff.click();
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.every((cell) => getComputedStyle(cell).boxShadow === 'none')
  )).toBe(true);
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.map((cell) => [cell.__data__.GroupID, cell.__data__.MetricID, getComputedStyle(cell).backgroundColor]).sort()
  )).toEqual(await page.evaluate(() => window.actionBorderBackgrounds));
  expect(await values()).toEqual({ '1001': '50', '1002': '75' });
  expect(await overview.locator('.group-overview--comparison-detail').innerText()).toBe(detailText);
  await overview.getByRole('columnheader', { name: 'Review Priority Score', exact: true }).click();
  await overview.getByRole('columnheader', { name: 'Review Priority Score', exact: true }).click();
  await expect(overview.locator('td.group-overview--comparisonRiskScore').first()).toHaveText('50');
  await page.evaluate(() => window.actionWindowRedraw());
  expect(await values()).toEqual({ '1001': '50', '1002': '75' });
  await expect(actionsOff).toHaveAttribute('aria-pressed', 'true');
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await actions.getByRole('button', { name: 'On', exact: true }).click();
  expect(await markedCells()).toEqual(expectedMarks);
  expect(await actionStyles()).toEqual(expectedActionStyles);
  await expect(overview.getByRole('columnheader', { name: 'Review Priority Score', exact: true })).toBeVisible();
  expect((await overview.locator('td.group-overview--siteRiskScore').allTextContents()).sort())
    .toEqual(baseline.sort());
  expect(await flags()).toEqual(originalFlags);
  await overview.screenshot({ path: test.info().outputPath('action-window-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(actions).toBeVisible();
  await expect(points).toBeVisible();
  expect(await overview.locator('.group-overview--action-controls').evaluate((controls) =>
    [...controls.children].every((control) => control.getBoundingClientRect().right <= controls.getBoundingClientRect().right + 1)
  )).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const scrollRegion = overview.getByRole('region', { name: 'Site overview table' });
  expect(await scrollRegion.evaluate((region) => region.scrollWidth > region.clientWidth)).toBe(true);
  await scrollRegion.evaluate((region) => { region.scrollLeft = region.scrollWidth; });
  await expect(overview.locator('td.group-overview--metric:has(svg.gsm-action-mark)').first()).toBeInViewport();
  await overview.screenshot({ path: test.info().outputPath('action-window-mobile.png') });
  expect(errors).toEqual([]);
});

// Labels and option values are plain data - GroupIDs, country names, outcome
// labels - so markup in them is a report-rendering injection, never intent.
test('select control renders labels and values as text, not markup', async ({ page }) => {
  await page.goto(ISOLATED);
  const result = await page.evaluate(() => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    addSelectControl(host, '<img src=x onerror="window.__pwned=1">', ['<b>v</b>'], true, 'None');
    return {
      labelHasElement: !!host.querySelector('.gsm-widget-control--label img'),
      optionHasElement: !!host.querySelector('option b'),
      optionText: host.querySelectorAll('option')[1].textContent,
    };
  });
  expect(result).toEqual({ labelHasElement: false, optionHasElement: false, optionText: '<b>v</b>' });
});
