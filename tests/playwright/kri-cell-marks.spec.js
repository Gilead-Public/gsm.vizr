const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const lib = (name) => path.resolve(__dirname, '../../inst/htmlwidgets/lib', name);
const read = (name) => fs.readFileSync(lib(name), 'utf8');

// days before ActionAsOfDate 2026-11-04
const daysAgo = (days) => new Date(Date.UTC(2026, 10, 4) - days * 86400000).toISOString().slice(0, 10);

// [MetricID, Flag, ActionState, days ago] - a missing state means no detail row
const KRIS = [
  ['kri0001', 2, 'Closed Action', 20],
  ['kri0002', 1, 'Open Action', 10],
  ['kri0003', 2, 'No Action', 30],
  ['kri0004', 2, 'Awaiting Triage', 5],
  ['kri0005', -1, 'No Action', 120],
  ['kri0006', 2],
  ['kri0007', 0, 'Closed Action', 15],
  ['kri0008', 0],
  ['kri0009', 1, null, 3],
  ['kri0010', 2, 'Open Action; Closed Action', 8]
];
const EXPECTED = {
  kri0001: 'closed', kri0002: 'open', kri0003: 'none', kri0004: 'open', kri0005: 'unaddressed',
  kri0006: 'unaddressed', kri0007: 'closed', kri0008: null, kri0009: 'open', kri0010: 'open'
};

function fixture(dated = true) {
  const results = KRIS.map(([MetricID, Flag]) => ({
    StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
    MetricID, Flag, Score: Flag, Metric: 0.5, Numerator: 1, Denominator: 2
  }));
  results.push(
    { StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
      MetricID: 'srs0001', Numerator: 120, Denominator: 218, Metric: 55, Score: 55, Flag: null },
    { StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
      MetricID: 'srs0002', Numerator: 80, Denominator: 218, Metric: 37, Score: 37, Flag: null }
  );
  const detail = KRIS.filter((kri) => kri.length > 2).map(([MetricID, Flag, ActionState, days]) => ({
    StudyID: 'TEST-STUDY', GroupID: '1001', MetricID, Flag, Weight: 4, EffectiveWeight: 4,
    ActionState, LastActionedDate: daysAgo(days), DaysSinceAction: days,
    ActionAsOfDate: '2026-11-04', ...(dated ? { ActionWindowDays: 90 } : {})
  }));
  const metrics = KRIS.map(([MetricID], index) => ({
    MetricID, Metric: `KRI ${index + 1}`, Abbreviation: MetricID.toUpperCase(), GroupLevel: 'Site',
    Priority: index + 1, Numerator: 'Events', Denominator: 'Participants', Score: 'Score', Threshold: '1,2'
  }));
  return { results, detail, metrics };
}

async function renderOverview(page, dated = true) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addScriptTag({ path: lib('gsm.viz-2.4.1/index.js') });
  await page.addStyleTag({ path: lib('gsm.viz-2.4.1/main.css') });
  await page.addScriptTag({ content: read('kriCellMarks.js') });
  await page.evaluate(({ script, data }) => {
    const host = document.createElement('div');
    host.id = 'overview';
    document.body.replaceChildren(host);
    const input = {
      dfResults: data.results, dfMetrics: data.metrics, dfComparisonRiskDetail: data.detail,
      strComparisonRiskMetric: 'srs0002', strComparisonRiskLabel: 'Adjusted Risk Score'
    };
    const instance = gsmViz.default.groupOverview(host, data.results, {
      GroupLevel: 'Site', SiteRiskScoreMetricID: 'srs0001',
      ComparisonRiskScoreMetricID: 'srs0002', ComparisonRiskScoreLabel: 'Adjusted Risk Score'
    }, [{ GroupID: '1001', GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: 'Example' }],
    data.metrics);
    // Frame the table as Widget_GroupOverview does.
    const table = host.querySelector('table.group-overview');
    const frame = document.createElement('div');
    frame.className = 'group-overview--scroll';
    table.before(frame);
    frame.appendChild(table);
    window.iconsBefore = Object.fromEntries([...host.querySelectorAll('td.group-overview--metric')]
      .map((cell) => [cell.__data__.MetricID, cell.querySelector('svg').outerHTML]));
    const attach = new Function(`${script}\nreturn addComparisonRiskDetail;`)();
    attach(host, input);
    window.redraw = () => instance.updateTable(data.results);
  }, { script: read('addComparisonRiskDetail.js'), data: fixture(dated) });
  return { overview: page.locator('#overview'), errors };
}

const markStates = (overview) => overview.locator('td.group-overview--metric').evaluateAll((cells) =>
  Object.fromEntries(cells.map((cell) => {
    const mark = cell.querySelector('svg.gsm-action-mark');
    return [cell.__data__.MetricID, mark ? mark.getAttribute('data-action-state') : null];
  })));

test('KRI cells carry one status mark per action state (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page);

  expect(await markStates(overview)).toEqual(EXPECTED);
  await expect(overview.locator('.group-overview--recent-action')).toHaveCount(0);
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.filter((cell) => cell.style.boxShadow !== '').length)).toBe(0);
  expect(await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.every((cell) => cell.querySelector('svg:not(.gsm-action-mark)').outerHTML ===
      window.iconsBefore[cell.__data__.MetricID]))).toBe(true);

  const boxes = await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.filter((cell) => cell.querySelector('svg.gsm-action-mark')).map((cell) => {
      const mark = cell.querySelector('svg.gsm-action-mark').getBoundingClientRect();
      const icon = cell.querySelector('svg:not(.gsm-action-mark)').getBoundingClientRect();
      const td = cell.getBoundingClientRect();
      return { mark: mark.toJSON(), icon: icon.toJSON(), td: td.toJSON() };
    }));
  expect(boxes).toHaveLength(9);
  boxes.forEach(({ mark, icon, td }) => {
    expect(mark.width).toBeGreaterThan(0);
    expect(mark.width).toBeLessThanOrEqual(10);
    expect(mark.height).toBeLessThanOrEqual(10);
    expect(mark.left).toBeGreaterThanOrEqual(td.left);
    expect(mark.right).toBeLessThanOrEqual(td.right);
    expect(mark.top).toBeGreaterThanOrEqual(td.top);
    expect(mark.bottom).toBeLessThanOrEqual(td.bottom);
    // upper right of the flag icon
    expect(mark.left + mark.width / 2).toBeGreaterThan(icon.left + icon.width / 2);
    expect(mark.top + mark.height / 2).toBeLessThan(icon.top + icon.height / 2);
  });
  expect(await overview.locator('svg.gsm-action-mark').evaluateAll((marks) =>
    marks.every((mark) => mark.getAttribute('aria-hidden') === 'true' &&
      mark.getAttribute('viewBox') === '0 0 12 12'))).toBe(true);

  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  await expect(legend).toBeVisible();
  expect(await legend.getByRole('listitem').allTextContents())
    .toEqual(['Closed action', 'Open action', 'No action needed', 'Not addressed in 90 days']);

  const kri0003 = overview.locator('td.group-overview--metric').filter({
    has: page.locator('svg.gsm-action-mark[data-action-state="none"]') });
  await expect(kri0003).toHaveAttribute('title', /Latest action: No Action/);
  await expect(kri0003).toHaveAttribute('aria-description', /Latest action: No Action/);

  const toggle = overview.getByRole('checkbox', { name: 'Show actions within 90 days' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await expect(legend.getByRole('listitem')).toHaveCount(0);
  await toggle.check();
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(9);
  expect(await markStates(overview)).toEqual(EXPECTED);

  await page.evaluate(() => window.redraw());
  await expect.poll(() => markStates(overview)).toEqual(EXPECTED);
  await overview.locator('th').filter({ hasText: 'KRI0003' }).click();
  await expect.poll(() => markStates(overview)).toEqual(EXPECTED);
  await expect(toggle).toBeChecked();
  expect(errors).toEqual([]);
});

test('KRI cells get no marks or action checkbox without dated detail (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, false);
  await expect(overview.locator('td.group-overview--metric')).toHaveCount(10);
  await expect(overview.getByRole('checkbox', { name: 'Show actions within 90 days' })).toHaveCount(0);
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('kriCellMarks reads numbers whether they arrive as numbers or text (#17)', async ({ page }) => {
  await page.addScriptTag({ content: read('kriCellMarks.js') });
  const out = await page.evaluate(() => {
    const m = gsmKriCellMarks;
    return {
      numbers: [8, '8', '0.5', 'NA', '', null, undefined, 'abc', NaN, Infinity].map(m.toNumber),
      formatted: [0.25, 0.04, 8, 0.1 + 0.2, '16'].map(m.formatPoints),
      states: [
        m.markState({ ActionState: 'Closed Action' }, 0, true),
        m.markState({ ActionState: 'No Action' }, 2, true),
        m.markState({ ActionState: 'NA' }, 2, true),
        m.markState(undefined, '2', false),
        m.markState(undefined, 'NA', false),
        m.markState(undefined, 0, false)
      ]
    };
  });
  expect(out.numbers).toEqual([8, 8, 0.5, null, null, null, null, null, null, null]);
  expect(out.formatted).toEqual(['0.25', '0.04', '8', '0.3', '16']);
  expect(out.states).toEqual(['closed', 'none', 'open', 'unaddressed', null, null]);
});

// gsm.viz 2.4.1 throws rather than draw no table, so a stub stands in for a
// version that draws nothing.
test('GroupOverview renders without a table and without page errors (#17)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addScriptTag({ content: `window.fixture = ${JSON.stringify(fixture())};` });
  await page.addScriptTag({ content: `
    window.HTMLWidgets = { widget: (def) => { window.widgetDef = def; } };
    window.gsmViz = { default: { groupOverview: () => ({ updateTable() {} }) } };` });
  for (const name of ['addGroupSubset.js', 'kriCellMarks.js', 'addComparisonRiskDetail.js']) {
    await page.addScriptTag({ content: read(name) });
  }
  await page.addScriptTag({ path: path.resolve(__dirname, '../../inst/htmlwidgets/Widget_GroupOverview.js') });
  const frames = await page.evaluate(() => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const { detail, results } = window.fixture;
    window.widgetDef.factory(el).renderValue({
      dfResults: results, dfGroups: [], dfMetrics: [], strGroupLevel: 'Site',
      dfComparisonRiskDetail: detail, strComparisonRiskMetric: 'srs0002'
    });
    return el.querySelectorAll('.group-overview--scroll').length;
  });
  expect(errors).toEqual([]);
  expect(frames).toBe(0);
});
