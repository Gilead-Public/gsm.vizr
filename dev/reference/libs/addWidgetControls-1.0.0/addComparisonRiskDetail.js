/**
 * Explain the second risk score column of a group overview table.
 *
 * Clicking a score in that column opens a row directly under the group listing
 * the KRIs behind it, with their action state and whether each counts toward
 * the score. The score is its own measure, so it is not compared with the site
 * risk score. Does nothing unless the column is displayed and per-KRI detail
 * was supplied.
 *
 * @param {HTMLElement} el - widget element containing the group overview table
 * @param {Object} input - widget input from Widget_GroupOverview()
 *
 * @returns {undefined}
 */
const addComparisonRiskDetail = function (el, input) {
    const detail = input.dfComparisonRiskDetail;
    const comparisonMetric = input.strComparisonRiskMetric;
    if (!Array.isArray(detail) || detail.length === 0 || !comparisonMetric) return;

    const isMissing = (value) =>
        value === null || value === undefined || value === 'NA' || value === '';

    const scores = {};
    input.dfResults.forEach((result) => {
        if (result.MetricID === comparisonMetric) {
            scores[result.GroupID] = parseFloat(result.Score);
        }
    });

    const totals = {};
    input.dfResults.forEach((result) => {
        if (result.MetricID === comparisonMetric) {
            totals[result.GroupID] = result.Denominator;
        }
    });

    const metricLabels = {};
    (input.dfMetrics || []).forEach((metric) => {
        metricLabels[metric.MetricID] = metric.Abbreviation || metric.Metric || metric.MetricID;
    });

    const detailByGroup = {};
    detail.forEach((row) => {
        (detailByGroup[row.GroupID] = detailByGroup[row.GroupID] || []).push(row);
    });

    const datedDetail = detail.find((row) => !isMissing(row.ActionWindowDays));
    const dateWindowMode = datedDetail !== undefined;
    const windowDays = 90;
    let selectedGroup = null;
    let controls = null;
    let subset = null;
    const isRecent = (row) => dateWindowMode && !isMissing(row.LastActionedDate) &&
        !isMissing(row.DaysSinceAction) &&
        Number.isFinite(Number(row.DaysSinceAction)) &&
        Number(row.DaysSinceAction) >= 0 && Number(row.DaysSinceAction) <= windowDays;
    const hasRecentFlag = (row) => {
        const hasHistory = Object.prototype.hasOwnProperty.call(row, 'DaysSinceFlag');
        const flag = hasHistory ? row.LastFlaggedFlag : row.Flag;
        const snapshot = hasHistory ? row.LastFlaggedDate : row.SnapshotDate ||
            input.dfResults.find((result) => result.GroupID === row.GroupID && result.MetricID === row.MetricID)?.SnapshotDate;
        const age = hasHistory ? row.DaysSinceFlag :
            (Date.parse(row.ActionAsOfDate || datedDetail?.ActionAsOfDate) - Date.parse(snapshot)) / 86400000;
        return !isMissing(flag) && Number.isFinite(Number(flag)) && Number(flag) !== 0 &&
            !isMissing(age) && Number.isFinite(Number(age)) && Number(age) >= 0 && Number(age) <= windowDays;
    };
    const actionReason = (row) => dateWindowMode
        ? row.ActionReason || row.ActionCoverageReason || row.ActionRecency || 'Unknown'
        : row.ActionState;
    const detailFlag = (row) => dateWindowMode && hasRecentFlag(row) && !isMissing(row.LastFlaggedFlag)
        ? row.LastFlaggedFlag
        : dateWindowMode && isRecent(row) && !isMissing(row.ActionedFlag) ? row.ActionedFlag : row.Flag;
    const actionTimestamp = (row) => {
        const timestamp = isMissing(row.LastActionedDate) ? NaN : Date.parse(row.LastActionedDate);
        return Number.isFinite(timestamp) ? timestamp : -Infinity;
    };
    const flagMagnitude = (row) => {
        const flag = detailFlag(row);
        return !isMissing(flag) && Number.isFinite(Number(flag)) ? Math.abs(Number(flag)) : -Infinity;
    };
    const kriOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    const reviewRows = (rows) => rows
        .map((row) => isMissing(row.Flag) ? {
            ...row,
            Flag: input.dfResults.find((result) =>
                result.GroupID === row.GroupID && result.MetricID === row.MetricID)?.Flag
        } : row)
        .filter((row) => dateWindowMode ? hasRecentFlag(row) || isRecent(row) :
            !isMissing(row.Flag) && Number.isFinite(Number(row.Flag)) && Number(row.Flag) !== 0)
        .sort((left, right) => {
            const leftDate = actionTimestamp(left);
            const rightDate = actionTimestamp(right);
            if (leftDate !== rightDate) return leftDate > rightDate ? -1 : 1;
            const leftSeverity = flagMagnitude(left);
            const rightSeverity = flagMagnitude(right);
            if (leftSeverity !== rightSeverity) return leftSeverity > rightSeverity ? -1 : 1;
            return kriOrder.compare(String(left.MetricID), String(right.MetricID));
        });
    const countedLabel = (row) => {
        const weight = gsmKriCellMarks.toNumber(row.Weight);
        const effective = gsmKriCellMarks.toNumber(row.EffectiveWeight);
        return weight === null ? 'Not weighted' : effective === null ? 'Unknown' :
            effective <= 0 ? 'No' : effective < weight ? 'Partly' : 'Yes';
    };
    const displayedState = (row) => dateWindowMode &&
        (isMissing(row.ActionState) || ['Not flagged', 'Not assessed'].includes(row.ActionState))
        ? 'Not recorded' : row.ActionState;
    const latestActionText = (row) => {
        const state = displayedState(row);
        return `Latest action: ${isMissing(state) ? 'Not recorded' : state}. ` +
            `Last addressed: ${isMissing(row.LastActionedDate) ? '-' : row.LastActionedDate}. ` +
            `Days ago: ${isMissing(row.DaysSinceAction) ? '-' : row.DaysSinceAction}.`;
    };
    const buildPanel = () => {
        const panel = document.createElement('div');
        panel.style.cssText = 'padding: 4px 8px 8px; font-size: 0.9em; text-align: left; overflow-x: auto;';

        const rows = reviewRows(detailByGroup[selectedGroup] || []);

        const heading = document.createElement('div');
        heading.style.cssText = 'font-weight: bold; margin-bottom: 6px;';
        heading.textContent =
            `${selectedGroup}: ${input.strComparisonRiskLabel} ${Math.round(scores[selectedGroup])}`;
        panel.appendChild(heading);

        // A grid of divs rather than a nested table: the group overview selects
        // every <tr> under its tbody, and nested rows would break its redraw.
        const grid = document.createElement('div');
        grid.className = 'group-overview--comparison-detail-grid';
        grid.setAttribute('role', 'table');
        const headers = dateWindowMode
            ? ['KRI', 'Flag', 'Action state', 'Last Addressed', 'Days Ago', 'Counted']
            : ['KRI', 'Flag', 'Action state', 'Signal snapshot', 'Counted'];
        grid.style.cssText =
            `display: inline-grid; grid-template-columns: repeat(${headers.length}, max-content); column-gap: 20px; row-gap: 3px;`;
        const addCell = (parent, content, header = false) => {
            const cell = document.createElement('div');
            cell.textContent = content;
            cell.setAttribute('role', header ? 'columnheader' : 'cell');
            if (header) cell.style.cssText = 'font-weight: bold; border-bottom: 1px solid #ccc;';
            parent.appendChild(cell);
        };
        const headerRow = document.createElement('div');
        headerRow.setAttribute('role', 'row');
        headerRow.style.display = 'contents';
        headers.forEach((label) => addCell(headerRow, label, true));
        grid.appendChild(headerRow);

        rows.forEach((row) => {
            const counted = countedLabel(row);
            const line = document.createElement('div');
            line.setAttribute('role', 'row');
            line.dataset.metricId = row.MetricID;
            line.style.display = 'contents';
            if (!dateWindowMode && counted === 'No') line.style.color = '#666';
            const displayedFlag = detailFlag(row);
            const displayedActionState = displayedState(row);
            const values = [
                metricLabels[row.MetricID] || row.MetricID,
                isMissing(displayedFlag) ? '-' : displayedFlag,
                isMissing(displayedActionState) ? 'Missing' : displayedActionState,
                ...(dateWindowMode ? [
                    isMissing(row.LastActionedDate) ? '-' : row.LastActionedDate,
                    isMissing(row.DaysSinceAction) ? '-' : row.DaysSinceAction
                ] : [isMissing(row.ActionSnapshotDate) ? '-' : row.ActionSnapshotDate]),
                counted
            ];
            values.forEach((value) => addCell(line, value));
            line.title = dateWindowMode
                ? `${latestActionText(row)} As of: ${row.ActionAsOfDate}; latest flagged snapshot: ${row.LastFlaggedDate || '-'}; current flag: ${isMissing(row.Flag) ? '-' : row.Flag}; extraction: ${row.ActionExtractionDate || '-'}; source: ${row.ActionedDateSource || '-'}; reason: ${actionReason(row)}`
                : '';
            grid.appendChild(line);
        });
        panel.appendChild(grid);
        return panel;
    };

    // The breakdown is an extra table row directly under the selected group.
    // The group overview's row join computes a key for every existing row, so
    // the detail row carries a key that matches no group; a redraw then
    // removes it and placeDetailRow() puts it back.
    const placeDetailRow = () => {
        el.querySelectorAll('tr.group-overview--comparison-detail').forEach((row) => row.remove());
        if (selectedGroup === null) return;

        const cell = [...el.querySelectorAll('td.group-overview--comparisonRiskScore')]
            .find((td) => td.__data__ && td.__data__.GroupID === selectedGroup);
        if (!cell) return; // selected group is filtered out of the table

        const groupRow = cell.parentNode;
        const detailRow = document.createElement('tr');
        detailRow.className = 'group-overview--comparison-detail';
        detailRow.__data__ = { key: '__comparison-detail__' };
        const detailCell = detailRow.insertCell();
        detailCell.colSpan = groupRow.cells.length;
        detailCell.style.cssText = 'background: #f7f7f7; border-left: 2px solid #ccc;';
        detailCell.appendChild(buildPanel());
        groupRow.after(detailRow);
    };

    // The group overview redraws its cells on sort and subset changes, so the
    // click affordance is re-applied whenever the table changes.
    const markClickable = () => {
        el.querySelectorAll('td.group-overview--comparisonRiskScore').forEach((cell) => {
            const datum = cell.__data__;
            if (!datum || !detailByGroup[datum.GroupID]) return;
            cell.style.cursor = 'pointer';
            cell.title = 'Click to see the KRIs behind this score.';
            cell.tabIndex = 0;
            cell.setAttribute('role', 'button');
            cell.setAttribute('aria-expanded', String(selectedGroup === datum.GroupID));
        });
        el.querySelectorAll('td.group-overview--metric').forEach((cell) => {
            const datum = cell.__data__;
            const row = datum && (detailByGroup[datum.GroupID] || []).find((item) => item.MetricID === datum.MetricID);
            if (dateWindowMode) {
                // The flag comes from the cell's own results row, so a flagged KRI
                // without score detail is still marked as not addressed.
                gsmKriCellMarks.drawMark(cell, controls.state.actions
                    ? gsmKriCellMarks.markState(row, datum && datum.Flag, Boolean(row && isRecent(row)))
                    : null);
            }
            gsmKriCellMarks.drawPoints(cell, row && row.EffectiveWeight,
                controls && controls.state.points ? controls.state.mode : null);
            if (row) {
                const action = dateWindowMode ? latestActionText(row) : '';
                const points = gsmKriCellMarks.pointsText(row.Weight, row.EffectiveWeight,
                    totals[datum.GroupID], input.strComparisonRiskLabel);
                cell.title = [datum.tooltipContent, action, points].filter(Boolean).join('\n');
                if (action) cell.setAttribute('aria-description', action);
            }
        });
    };

    const hasPoints = detail.some((row) => !isMissing(row.EffectiveWeight));
    if (dateWindowMode || hasPoints) {
        controls = gsmKriCellMarks.controls({
            hasActions: dateWindowMode,
            hasPoints,
            label: input.strComparisonRiskLabel,
            onChange: () => refresh(false)
        });
        const frame = el.querySelector('.group-overview--scroll');
        if (frame) frame.before(controls.element);
        // Shares the controls row to save a line of height; cleanup puts it back.
        subset = el.querySelector(':scope > .group-overview--subset');
        if (subset) controls.element.prepend(subset);
    }

    const refresh = (rebuildDetail) => {
        observer.disconnect();
        markClickable();
        const detailRow = el.querySelector('tr.group-overview--comparison-detail');
        const detailPlaced = detailRow &&
            detailRow.previousElementSibling &&
            detailRow.previousElementSibling.querySelector('td.group-overview--comparisonRiskScore') &&
            detailRow.previousElementSibling
                .querySelector('td.group-overview--comparisonRiskScore').__data__.GroupID === selectedGroup;
        if (rebuildDetail || (selectedGroup !== null && !detailPlaced)) placeDetailRow();
        observer.observe(el, { childList: true, subtree: true });
    };
    const observer = new MutationObserver(() => refresh(false));
    refresh(false);

    const toggleDetail = (event) => {
        const cell = event.target.closest('td.group-overview--comparisonRiskScore');
        if (!cell || !cell.__data__ || !detailByGroup[cell.__data__.GroupID]) return;
        const groupID = cell.__data__.GroupID;
        selectedGroup = selectedGroup === groupID ? null : groupID;
        refresh(true);
    };
    const keyboardDetail = (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (!event.target.matches('td.group-overview--comparisonRiskScore')) return;
        event.preventDefault();
        toggleDetail(event);
    };
    const beforeSort = (event) => {
        if (!event.target.closest('th')) return;
        observer.disconnect();
        el.querySelectorAll('tr.group-overview--comparison-detail').forEach((row) => row.remove());
        requestAnimationFrame(() => refresh(true));
    };
    el.addEventListener('click', toggleDetail);
    el.addEventListener('keydown', keyboardDetail);
    el.addEventListener('click', beforeSort, true);

    return () => {
        observer.disconnect();
        el.querySelectorAll('td.group-overview--metric').forEach((cell) => {
            gsmKriCellMarks.drawMark(cell, null);
            gsmKriCellMarks.drawPoints(cell, null, null);
        });
        el.removeEventListener('click', toggleDetail);
        el.removeEventListener('keydown', keyboardDetail);
        el.removeEventListener('click', beforeSort, true);
        if (subset) el.prepend(subset);
        if (controls) controls.element.remove();
    };
};
