const { test, expect } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

const lib = (name) => path.resolve(__dirname, '../../inst/htmlwidgets/lib', name);
const read = (name) => fs.readFileSync(lib(name), 'utf8');

const actionsSwitch = (scope) => scope.getByRole('group', { name: 'Actions within 90 days' });
const pointsSwitch = (scope, label = 'Adjusted Risk Score') => scope.getByRole('group', { name: `Points in ${label}` });
const pick = (group, name) => group.getByRole('button', { name, exact: true }).click();

// days before ActionAsOfDate 2026-11-04
const daysAgo = (days) => new Date(Date.UTC(2026, 10, 4) - days * 86400000).toISOString().slice(0, 10);

// [MetricID, Flag, ActionState, days ago, Weight, EffectiveWeight] - a missing state means no detail row.
// kri0002 carries its weights as text and kri0013 a missing effective weight, as the widgets serialise them.
const KRIS = [
  ['kri0001', 2, 'Closed Action', 20, 8, 8],
  ['kri0002', 1, 'Open Action', 10, '2', '2'],
  ['kri0003', 2, 'No Action', 30, 16, 0],
  ['kri0004', 2, 'Awaiting Triage', 5, 32, 32],
  ['kri0005', -1, 'No Action', 120, 1, 1],
  ['kri0006', 2],
  ['kri0007', 0, 'Closed Action', 15, 0, 0],
  ['kri0008', 0],
  ['kri0009', 1, null, 3, 3, 3],
  ['kri0010', 2, 'Open Action; Closed Action', 8, 64, 64],
  ['kri0011', 2, 'Open Action', 2, 1, 0.5],
  ['kri0012', 1, 'Open Action', 4, 1, 0.25],
  ['kri0013', 2, 'Open Action', 6, 4, 'NA']
];
const EXPECTED = {
  kri0001: 'closed', kri0002: 'open', kri0003: 'none', kri0004: 'open', kri0005: 'unaddressed',
  kri0006: 'unaddressed', kri0007: 'closed', kri0008: null, kri0009: 'open', kri0010: 'open',
  kri0011: 'open', kri0012: 'open', kri0013: 'open'
};
const SHADES = {
  kri0001: 'rgb(198, 205, 215)', kri0005: 'rgb(242, 244, 246)', kri0004: 'rgb(168, 179, 194)',
  kri0010: 'rgb(168, 179, 194)', kri0011: 'rgb(242, 244, 246)', kri0012: 'rgb(242, 244, 246)'
};
const UNSHADED = ['kri0003', 'kri0006', 'kri0007', 'kri0008', 'kri0013'];

function fixture(dated = true, label = 'Adjusted Risk Score', total = 218, second = false) {
  const results = KRIS.map(([MetricID, Flag]) => ({
    StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
    MetricID, Flag, Score: Flag, Metric: 0.5, Numerator: 1, Denominator: 2
  }));
  results.push(
    { StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
      MetricID: 'srs0001', Numerator: 120, Denominator: 218, Metric: 55, Score: 55, Flag: null },
    { StudyID: 'TEST-STUDY', GroupID: '1001', GroupLevel: 'Site', SnapshotDate: '2026-11-04',
      MetricID: 'srs0002', Numerator: 80, Denominator: total, Metric: 37, Score: 37, Flag: null }
  );
  // A second, unflagged site lets a column sort change the row order.
  if (second) {
    results.push(...results.filter((row) => row.MetricID.startsWith('kri')).map((row) =>
      ({ ...row, GroupID: '1002', Flag: 0, Score: 0 })));
  }
  const detail = KRIS.filter((kri) => kri.length > 2).map(([MetricID, Flag, ActionState, days, Weight, EffectiveWeight]) => ({
    StudyID: 'TEST-STUDY', GroupID: '1001', MetricID, Flag, Weight, EffectiveWeight,
    ActionState, LastActionedDate: daysAgo(days), DaysSinceAction: days,
    ActionAsOfDate: '2026-11-04', ...(dated ? { ActionWindowDays: 90 } : {})
  }));
  const metrics = KRIS.map(([MetricID], index) => ({
    MetricID, Metric: `KRI ${index + 1}`, Abbreviation: MetricID.toUpperCase(), GroupLevel: 'Site',
    Priority: index + 1, Numerator: 'Events', Denominator: 'Participants', Score: 'Score', Threshold: '1,2'
  }));
  return { results, detail, metrics, label };
}

async function renderOverview(page, dated = true, options = {}) {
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
      dfResults: data.results, dfMetrics: data.metrics, dfComparisonRiskDetail: data.bare ? [] : data.detail,
      strComparisonRiskMetric: 'srs0002', strComparisonRiskLabel: data.label
    };
    const instance = gsmViz.default.groupOverview(host, data.results, {
      GroupLevel: 'Site', SiteRiskScoreMetricID: 'srs0001',
      ComparisonRiskScoreMetricID: 'srs0002', ComparisonRiskScoreLabel: data.label
    }, ['1001', '1002'].map((GroupID) => ({ GroupID, GroupLevel: 'Site', Param: 'InvestigatorLastName', Value: 'Example' })),
    data.metrics);
    // Frame the table as Widget_GroupOverview does.
    const table = host.querySelector('table.group-overview');
    const frame = document.createElement('div');
    frame.className = 'group-overview--scroll';
    table.before(frame);
    frame.appendChild(table);
    window.iconsBefore = Object.fromEntries([...host.querySelectorAll('td.group-overview--metric')]
      .map((cell) => [cell.__data__.MetricID, cell.querySelector('svg').outerHTML]));
    const [addSubset, attach] = new Function(`${script}\nreturn [addGroupSubset, addComparisonRiskDetail];`)();
    addSubset(host, instance, data.results, 'all');
    attach(host, input);
    window.redraw = () => instance.updateTable(data.results);
  }, { script: read('addGroupSubset.js') + read('addComparisonRiskDetail.js'), data: { ...fixture(dated, options.label, options.total, options.second), bare: Boolean(options.bare) } });
  const overview = page.locator('#overview');
  // The report opens with both switches off; most tests start from marks and shading shown.
  if (!options.asLoaded) {
    const actions = actionsSwitch(overview);
    const points = pointsSwitch(overview, options.label);
    if (await actions.count()) await pick(actions, 'On');
    if (await points.count()) await pick(points, 'Shading');
  }
  return { overview, errors };
}

const markStates = (overview) => overview.locator('td.group-overview--metric').evaluateAll((cells) =>
  Object.fromEntries(cells.filter((cell) => cell.__data__.GroupID === '1001').map((cell) => {
    const mark = cell.querySelector('svg.gsm-action-mark');
    return [cell.__data__.MetricID, mark ? mark.getAttribute('data-action-state') : null];
  })));

// The click handler redraws on the next frame, so assert only after the rows
// have actually been reordered. Needs the two-site fixture.
const rowOrder = (overview) => overview.locator('td.group-overview--GroupLabel')
  .evaluateAll((cells) => cells.map((cell) => cell.__data__.GroupID));
async function sortAndSettle(page, overview, header) {
  const before = await rowOrder(overview);
  expect(before).toEqual(['1001', '1002']);
  const sorted = overview.locator('th').filter({ hasText: header });
  await sorted.click();
  if ((await rowOrder(overview)).join() === before.join()) await sorted.click();
  await expect.poll(() => rowOrder(overview)).not.toEqual(before);
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const cellInfo = (overview, fn) => overview.locator('td.group-overview--metric').evaluateAll((cells, source) => {
  const read = new Function('cell', `return (${source})(cell)`);
  return Object.fromEntries(cells.filter((cell) => cell.__data__.GroupID === '1001')
    .map((cell) => [cell.__data__.MetricID, read(cell)]));
}, fn.toString());
const tooltipLast = (overview) => cellInfo(overview, (cell) => cell.title.split('\n').at(-1));
const shadeOf = (overview) => cellInfo(overview, (cell) => cell.classList.contains('gsm-points')
  ? cell.style.getPropertyValue('--gsm-points-color') : null);
const numbersOf = (overview) => cellInfo(overview, (cell) => {
  const n = cell.querySelector(':scope > span.gsm-points-number');
  return n ? n.textContent : null;
});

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
  expect(boxes).toHaveLength(12);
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
  expect((await legend.getByRole('listitem').allTextContents()).slice(0, 4))
    .toEqual(['Closed action', 'Open action', 'No action needed', 'Not addressed in 90 days']);

  const kri0003 = overview.locator('td.group-overview--metric').filter({
    has: page.locator('svg.gsm-action-mark[data-action-state="none"]') });
  await expect(kri0003).toHaveAttribute('title', /Latest action: No Action/);
  await expect(kri0003).toHaveAttribute('aria-description', /Latest action: No Action/);

  const actionsOn = actionsSwitch(overview).getByRole('button', { name: 'On', exact: true });
  await expect(actionsOn).toHaveAttribute('aria-pressed', 'true');
  await pick(actionsSwitch(overview), 'Off');
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await expect(legend.getByRole('listitem')).toHaveCount(1);
  await pick(actionsSwitch(overview), 'On');
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(12);
  expect(await markStates(overview)).toEqual(EXPECTED);

  await page.evaluate(() => window.redraw());
  await expect.poll(() => markStates(overview)).toEqual(EXPECTED);
  await expect(actionsOn).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('KRI cells get no marks or action switch without dated detail (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, false);
  await expect(overview.locator('td.group-overview--metric')).toHaveCount(13);
  await expect(actionsSwitch(overview)).toHaveCount(0);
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

test('flagged cells are shaded by points on a tile behind the icon (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page);
  const shades = await shadeOf(overview);
  Object.entries(SHADES).forEach(([id, color]) => expect(shades[id], id).toBe(color));
  expect(shades.kri0002).not.toBeNull(); // weights as text
  expect(shades.kri0009).not.toBeNull();
  UNSHADED.forEach((id) => expect(shades[id], id).toBeNull());
  expect(errors).toEqual([]);

  const cell = overview.locator('td.group-overview--metric').filter({
    has: page.locator('svg.gsm-action-mark[data-action-state="closed"]') }).first();
  const tile = () => cell.evaluate((td) => ({
    tile: getComputedStyle(td, '::before').backgroundColor,
    own: getComputedStyle(td).backgroundColor,
    svgs: [...td.children].filter((child) => child.tagName === 'svg').length,
    markPosition: getComputedStyle(td.querySelector('svg.gsm-action-mark')).position,
    // relative to the cell, so a changed controls row cannot move it
    icon: (({ left, top, width, height }, box) =>
      ({ left: left - box.left, top: top - box.top, width, height }))(
      td.querySelector('svg:not(.gsm-action-mark)').getBoundingClientRect(), td.getBoundingClientRect())
  }));
  const shaded = await tile();
  expect(shaded.tile).toBe('rgb(198, 205, 215)');
  expect(shaded.own).toBe('rgba(0, 0, 0, 0)');
  expect(shaded.svgs).toBe(2);
  expect(shaded.markPosition).toBe('absolute');
  await cell.hover();
  const hovered = await tile();
  expect(hovered.tile).toBe('rgb(198, 205, 215)');
  expect(hovered.own).toBe('rgba(0, 0, 0, 0)');

  await pick(pointsSwitch(overview), 'Off');
  expect((await tile()).icon).toEqual(shaded.icon);
});

test('the flag icon gets a white halo only on shaded tiles (#17)', async ({ page }) => {
  const { overview } = await renderOverview(page);
  const filterOf = (id) => overview.locator('td.group-overview--metric').evaluateAll((cells, key) =>
    getComputedStyle(cells.find((td) => td.__data__.MetricID === key)
      .querySelector('svg:not(.gsm-action-mark)')).filter, id);
  const shades = await shadeOf(overview);
  expect(shades.kri0004).toBe('rgb(168, 179, 194)'); // the tile itself is unchanged
  expect(shades.kri0010).toBe('rgb(168, 179, 194)');
  for (const id of ['kri0004', 'kri0010']) {
    expect(await filterOf(id), id).toMatch(/drop-shadow\(rgb\(255, 255, 255\)/);
  }
  const amber = await overview.locator('td.group-overview--metric').evaluateAll((cells) => {
    const icon = cells.find((td) => td.__data__.MetricID === 'kri0002').querySelector('svg:not(.gsm-action-mark)');
    return getComputedStyle(icon.querySelector('path, circle, rect') || icon).fill;
  });
  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const fill = luminance(amber.match(/\d+/g).slice(0, 3).map(Number));
  // The halo borders the glyph, so the icon is measured against white.
  expect((1 + 0.05) / (fill + 0.05)).toBeGreaterThanOrEqual(1.5);

  await pick(pointsSwitch(overview), 'Numbers');
  expect(await filterOf('kri0004')).toBe('none');
  await pick(pointsSwitch(overview), 'Shading');
  expect(await filterOf('kri0003')).toBe('none'); // unshaded
  await pick(pointsSwitch(overview), 'Off');
  expect(await filterOf('kri0004')).toBe('none');
});

test('tooltips end with the points line and degrade without a usable total (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page);
  const last = await tooltipLast(overview);
  expect(last.kri0001).toBe('Adds 8 of 218 points');
  expect(last.kri0002).toBe('Adds 2 of 218 points');
  expect(last.kri0003).toBe('Excluded from Adjusted Risk Score (would add 16 of 218 points)');
  expect(last.kri0009).toBe('Adds 3 of 218 points');
  expect(last.kri0011).toBe('Adds 0.5 of 218 points');
  expect(last.kri0012).toBe('Adds 0.25 of 218 points');
  expect(last.kri0007).not.toMatch(/points/);
  expect(last.kri0013).not.toMatch(/points/);
  expect(errors).toEqual([]);
});

test('a total of NA drops "of N" from the points line (#17)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { total: 'NA' });
  expect((await tooltipLast(overview)).kri0001).toBe('Adds 8 points');
});

test('points copy names the score column by its label (#17)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { label: 'Review Priority Score' });
  await expect(pointsSwitch(overview, 'Review Priority Score').getByRole('button', { name: 'Shading' }))
    .toHaveAttribute('aria-pressed', 'true');
  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  await expect(legend.getByRole('listitem').last()).toContainText('Points added to Review Priority Score');
  expect((await tooltipLast(overview)).kri0003).toMatch(/^Excluded from Review Priority Score/);
});

test('Numbers mode prints the points and Off clears both modes (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  const ramp = legend.getByRole('listitem').last();
  await expect(ramp).toContainText('32+');

  await pick(pointsSwitch(overview), 'Numbers');
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);
  const numbers = await numbersOf(overview);
  expect(Object.fromEntries(Object.entries(numbers).filter(([, text]) => text !== null))).toEqual({
    kri0001: '8', kri0002: '2', kri0004: '32', kri0005: '1', kri0009: '3', kri0010: '64',
    kri0011: '0.5', kri0012: '0.25'
  });
  await expect(legend).not.toContainText('32+');
  await expect(pointsSwitch(overview).getByRole('button', { name: 'Numbers' })).toHaveAttribute('aria-pressed', 'true');

  await page.evaluate(() => window.redraw());
  await expect.poll(() => numbersOf(overview).then((n) => n.kri0001)).toBe('8');
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);

  await pick(pointsSwitch(overview), 'Shading');
  await expect(overview.locator('span.gsm-points-number')).toHaveCount(0);
  expect((await shadeOf(overview)).kri0001).toBe('rgb(198, 205, 215)');

  const pointsOff = pointsSwitch(overview).getByRole('button', { name: 'Off' });
  await pick(pointsSwitch(overview), 'Off');
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);
  await expect(overview.locator('span.gsm-points-number')).toHaveCount(0);
  expect(await legend.getByRole('listitem').allTextContents())
    .toEqual(['Closed action', 'Open action', 'No action needed', 'Not addressed in 90 days']);
  expect((await tooltipLast(overview)).kri0001).toBe('Adds 8 of 218 points');

  await page.evaluate(() => window.redraw());
  await sortAndSettle(page, overview, 'KRI0003');
  await expect(pointsOff).toHaveAttribute('aria-pressed', 'true');
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('points survive a column sort and the mark class follows the cell content (#17)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { second: true });
  await sortAndSettle(page, overview, 'KRI0004');
  expect((await shadeOf(overview)).kri0001).toBe('rgb(198, 205, 215)');
  expect(await markStates(overview)).toEqual(EXPECTED);
  // Marks and points each anchor to their cell without :has().
  const classes = await cellInfo(overview, (cell) => cell.classList.contains('gsm-cell-marked'));
  expect(classes.kri0008).toBe(false);
  expect(classes.kri0001).toBe(true);
  await pick(actionsSwitch(overview), 'Off');
  await pick(pointsSwitch(overview), 'Off');
  expect(Object.values(await cellInfo(overview, (cell) => cell.classList.contains('gsm-cell-marked')))
    .some(Boolean)).toBe(false);
});

test('detail without action dates still shows points (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, false);
  await expect(overview.getByRole('group')).toHaveCount(1);
  await expect(pointsSwitch(overview).getByRole('button', { name: 'Shading' })).toHaveAttribute('aria-pressed', 'true');
  expect((await shadeOf(overview)).kri0001).toBe('rgb(198, 205, 215)');
  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  await expect(legend.getByRole('listitem')).toHaveCount(1);
  await expect(legend).toContainText('Points added to Adjusted Risk Score');
  expect((await tooltipLast(overview)).kri0001).toBe('Adds 8 of 218 points');
  expect(errors).toEqual([]);
});

test('kriCellMarks points helpers clamp steps and treat missing labels alike (#17)', async ({ page }) => {
  await page.addScriptTag({ content: read('kriCellMarks.js') });
  const out = await page.evaluate(() => {
    const m = gsmKriCellMarks;
    return {
      steps: [1, 32, 64, 0.25, 0, null, 'NA', '8'].map(m.pointsStep),
      text: ['NA', '', null, undefined].map((label) => m.pointsText(16, 0, 218, label)),
      missing: [m.pointsText(4, 'NA', 218, 'X'), m.pointsText(0, 0, 218, 'X'), m.pointsText(8, 8, 0, 'X')]
    };
  });
  expect(out.steps).toEqual([0, 1, 1, 0, null, null, null, 0.6]);
  out.text.forEach((text) =>
    expect(text).toBe('Excluded from Adjusted Risk Score (would add 16 of 218 points)'));
  expect(out.missing).toEqual(['', '', 'Adds 8 points']);
});

test('the subset filter leads the controls row and filtering keeps marks (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  const controls = overview.locator('.group-overview--action-controls');
  const select = controls.locator('select');
  await expect(select).toHaveCount(1);
  expect(await controls.evaluate((el) => {
    const first = el.querySelector('.gsm-switch-field');
    return Boolean(el.firstElementChild.querySelector('select')) &&
      Boolean(el.querySelector('select').compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
  await expect(overview.locator('tbody tr')).toHaveCount(2);
  await select.selectOption('red/amber');
  await expect(overview.locator('tbody tr')).toHaveCount(1);
  expect(await markStates(overview)).toEqual(EXPECTED);
  await expect(controls.locator('select')).toHaveCount(1);
  expect(errors).toEqual([]);
});

async function expectNumbersWithoutMarks(overview) {
  expect(await overview.locator('span.gsm-points-number').count()).toBeGreaterThan(0);
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await expect(actionsSwitch(overview).getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await expect(pointsSwitch(overview).getByRole('button', { name: 'Numbers' })).toHaveAttribute('aria-pressed', 'true');
}

test('the points switch looks like the Repeat Measurements toggles (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true);
  const style = (name) => pointsSwitch(overview).getByRole('button', { name }).evaluate((el) => {
    const s = getComputedStyle(el);
    return { background: s.backgroundColor, color: s.color };
  });
  const group = await pointsSwitch(overview).evaluate((el) => {
    const s = getComputedStyle(el);
    return { radius: s.borderTopLeftRadius, border: s.borderTopColor };
  });
  expect(group).toEqual({ radius: '16px', border: 'rgb(60, 88, 127)' });
  expect(await style('Shading')).toEqual({ background: 'rgb(60, 88, 127)', color: 'rgb(255, 255, 255)' });
  expect(await style('Numbers')).toEqual({ background: 'rgb(255, 255, 255)', color: 'rgb(60, 88, 127)' });
  await pick(pointsSwitch(overview), 'Numbers');
  expect(await style('Numbers')).toEqual({ background: 'rgb(60, 88, 127)', color: 'rgb(255, 255, 255)' });
  expect(errors).toEqual([]);
});

test('Numbers mode and actions off survive a column sort (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Numbers');
  await pick(actionsSwitch(overview), 'Off');
  await sortAndSettle(page, overview, 'KRI0004');
  await expectNumbersWithoutMarks(overview);
  expect(errors).toEqual([]);
});

test('Numbers mode and actions off survive a subset change (#17)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Numbers');
  await pick(actionsSwitch(overview), 'Off');
  await overview.locator('.group-overview--action-controls select').selectOption('red/amber');
  await expect(overview.locator('tbody tr')).toHaveCount(1);
  await expectNumbersWithoutMarks(overview);
  expect(errors).toEqual([]);
});

test('without detail the subset filter stays outside any controls row (#17)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { second: true, bare: true });
  await expect(overview.locator('.group-overview--action-controls')).toHaveCount(0);
  await expect(overview.locator('select')).toHaveCount(1);
  expect(await overview.evaluate((el) => el.firstElementChild.querySelector('select') !== null)).toBe(true);
});

test('subset and both switches share one row with the legend below (#17)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { overview } = await renderOverview(page, true, { second: true });
  const tops = await overview.locator('.group-overview--action-controls').evaluate((el) => {
    const top = (node) => node.getBoundingClientRect().top;
    return {
      row: [...el.querySelectorAll('select, .gsm-switch-field')].map(top),
      legend: el.querySelector('.group-overview--action-legend').getBoundingClientRect().top,
      bottom: Math.max(...[...el.querySelectorAll('select, .gsm-switch-field')]
        .map((node) => node.getBoundingClientRect().bottom))
    };
  });
  expect(tops.row).toHaveLength(3);
  expect(Math.max(...tops.row) - Math.min(...tops.row)).toBeLessThan(8);
  expect(tops.legend).toBeGreaterThanOrEqual(tops.bottom - 1);
});

test('drawPoints draws the tile and the number together in both mode (#19)', async ({ page }) => {
  await page.addScriptTag({ content: read('kriCellMarks.js') });
  const out = await page.evaluate(() => {
    const table = document.createElement('table');
    table.innerHTML = '<tr><td></td></tr>';
    document.body.appendChild(table);
    const cell = table.querySelector('td');
    const draw = (weight, mode) => {
      gsmKriCellMarks.drawPoints(cell, weight, mode);
      const number = cell.querySelector(':scope > span.gsm-points-number');
      return {
        tile: cell.classList.contains('gsm-points') ? cell.style.getPropertyValue('--gsm-points-color') : null,
        number: number ? number.textContent : null,
        color: number ? getComputedStyle(number).color : null,
        weight: number ? getComputedStyle(number).fontWeight : null
      };
    };
    return {
      both: draw(64, 'both'), numbers: draw(64, 'numbers'), shade: draw(64, 'shade'),
      excluded: draw(0, 'both'), missing: draw('NA', 'both'), unknown: draw(64, 'other'), off: draw(64, null)
    };
  });
  expect(out.both).toEqual({ tile: 'rgb(168, 179, 194)', number: '64', color: 'rgb(27, 45, 74)', weight: '600' });
  expect(out.numbers).toEqual({ tile: null, number: '64', color: 'rgb(27, 45, 74)', weight: '600' });
  expect(out.shade).toEqual({ tile: 'rgb(168, 179, 194)', number: null, color: null, weight: null });
  const nothing = { tile: null, number: null, color: null, weight: null };
  for (const key of ['excluded', 'missing', 'unknown', 'off']) expect(out[key], key).toEqual(nothing);
  // WCAG contrast of the number on the darkest tile
  const luminance = (rgb) => {
    const [r, g, b] = rgb.match(/\d+/g).slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  expect((luminance(out.both.tile) + 0.05) / (luminance(out.both.color) + 0.05)).toBeGreaterThanOrEqual(6);
});

const BOTH_NUMBERS = {
  kri0001: '8', kri0002: '2', kri0004: '32', kri0005: '1', kri0009: '3', kri0010: '64',
  kri0011: '0.5', kri0012: '0.25'
};
async function expectBoth(overview) {
  const shades = await shadeOf(overview);
  Object.entries(SHADES).forEach(([id, color]) => expect(shades[id], id).toBe(color));
  UNSHADED.forEach((id) => expect(shades[id], id).toBeNull());
  const numbers = await numbersOf(overview);
  expect(Object.fromEntries(Object.entries(numbers).filter(([, text]) => text !== null))).toEqual(BOTH_NUMBERS);
  await expect(pointsSwitch(overview).getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true');
}

test('the report opens with actions and points off and no checkboxes (#19)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true, asLoaded: true });
  await expect(overview.getByRole('checkbox')).toHaveCount(0);
  expect(await actionsSwitch(overview).getByRole('button').allTextContents()).toEqual(['Off', 'On']);
  expect(await pointsSwitch(overview).getByRole('button').allTextContents())
    .toEqual(['Off', 'Shading', 'Numbers', 'Both']);
  for (const group of [actionsSwitch(overview), pointsSwitch(overview)]) {
    await expect(group.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
    await expect(group.locator('button:disabled')).toHaveCount(0);
  }
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);
  await expect(overview.locator('span.gsm-points-number')).toHaveCount(0);
  const legend = overview.getByRole('list', { name: 'KRI cell legend' });
  await expect(legend.getByRole('listitem')).toHaveCount(0);
  expect((await tooltipLast(overview)).kri0001).toBe('Adds 8 of 218 points'); // tooltip is independent of the switch

  // The empty legend holds its height, so turning a switch on does not move the table.
  const tableTop = () => overview.locator('table.group-overview').evaluate((el) => el.getBoundingClientRect().top);
  const before = await tableTop();
  await pick(actionsSwitch(overview), 'On');
  await pick(pointsSwitch(overview), 'Both');
  await expect(legend.getByRole('listitem')).toHaveCount(5);
  expect(await tableTop()).toBe(before);
  expect(errors).toEqual([]);
});

test('Both mode shows the tile and the number, with ramp and sample in the legend (#19)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Both');
  await expectBoth(overview);
  const item = overview.getByRole('list', { name: 'KRI cell legend' }).getByRole('listitem').last();
  await expect(item).toContainText('Points added to Adjusted Risk Score');
  await expect(item).toContainText('32+');
  expect(await item.evaluate((el) => {
    const ramp = el.querySelector('.gsm-points-ramp');
    const sample = el.querySelector('.gsm-points-number-sample');
    return Boolean(ramp && sample && sample.textContent === '8' &&
      (ramp.compareDocumentPosition(sample) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBe(true);
  // The number stays inside its cell and clear of the action mark.
  const boxes = await overview.locator('td.group-overview--metric').evaluateAll((cells) =>
    cells.filter((cell) => cell.__data__.GroupID === '1001' && cell.querySelector(':scope > .gsm-points-number'))
      .map((cell) => {
        const rect = (node) => node && node.getBoundingClientRect().toJSON();
        return { td: rect(cell), number: rect(cell.querySelector(':scope > .gsm-points-number')),
          mark: rect(cell.querySelector('svg.gsm-action-mark')) };
      }));
  expect(boxes).toHaveLength(8);
  boxes.forEach(({ td, number, mark }) => {
    expect(number.left).toBeGreaterThanOrEqual(td.left);
    expect(number.right).toBeLessThanOrEqual(td.right);
    expect(number.bottom).toBeLessThanOrEqual(td.bottom);
    if (mark) expect(number.top).toBeGreaterThanOrEqual(mark.bottom - 1);
  });
  await page.evaluate(() => window.redraw());
  await expect.poll(() => numbersOf(overview).then((n) => n.kri0001)).toBe('8');
  await expectBoth(overview);
  expect(errors).toEqual([]);
});

test('Both mode survives a column sort (#19)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Both');
  await sortAndSettle(page, overview, 'KRI0004');
  await expectBoth(overview);
});

test('Both mode survives a subset change (#19)', async ({ page }) => {
  const { overview } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Both');
  await overview.locator('.group-overview--action-controls select').selectOption('red/amber');
  await expect(overview.locator('tbody tr')).toHaveCount(1);
  await expectBoth(overview);
});

test('Off clears marks and points and stays off through a sort (#19)', async ({ page }) => {
  const { overview, errors } = await renderOverview(page, true, { second: true });
  await pick(pointsSwitch(overview), 'Both');
  await pick(pointsSwitch(overview), 'Off');
  await pick(actionsSwitch(overview), 'Off');
  await sortAndSettle(page, overview, 'KRI0004');
  await expect(overview.locator('svg.gsm-action-mark')).toHaveCount(0);
  await expect(overview.locator('td.gsm-points')).toHaveCount(0);
  await expect(overview.locator('span.gsm-points-number')).toHaveCount(0);
  await expect(pointsSwitch(overview).getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await pick(pointsSwitch(overview), 'Numbers');
  expect((await numbersOf(overview)).kri0001).toBe('8');
  expect(errors).toEqual([]);
});
