HTMLWidgets.widget({
    name: 'Widget_GroupOverview',
    type: 'output',
    factory: function(el, width, height) {
        let cleanupDetail = null;
        let countObserver = null;
        return {
            renderValue: function(input) {
                if (cleanupDetail) cleanupDetail();
                if (countObserver) countObserver.disconnect();
                el.querySelectorAll(':scope > .group-overview--scroll').forEach((frame) =>
                    frame.replaceWith(...frame.childNodes));
                if (input.bDebug)
                    console.log(input);

                // Generate site overview table.
                const instance = gsmViz.default.groupOverview(
                    el,
                    input.dfResults,
                    {
                        GroupLevel: input.strGroupLevel,
                        groupLabelKey: input.strGroupLabelKey,
                        SiteRiskScoreMetricID: input.strSiteRiskMetric,
                        ComparisonRiskScoreMetricID: input.strComparisonRiskMetric,
                        ComparisonRiskScoreLabel: input.strComparisonRiskLabel
                    },
                    input.dfGroups,
                    input.dfMetrics
                );

                // A frame of its own lets the table scroll sideways without the
                // page, whatever the column count.
                const table = el.querySelector(':scope > table.group-overview');
                // gsm.viz draws no table for some inputs (e.g. no results).
                if (table) {
                    const frame = document.createElement('div');
                    frame.className = 'group-overview--scroll';
                    frame.style.cssText = 'max-width: 100%; overflow-x: auto;';
                    frame.tabIndex = 0;
                    frame.setAttribute('role', 'region');
                    frame.setAttribute('aria-label', `${input.strGroupLevel} overview table`);
                    table.before(frame);
                    frame.appendChild(table);
                }

                // Add group subset dropdown.
                addGroupSubset(el, instance, input.dfResults, input.strGroupSubset);

                // Apply initial group subset.
                const groupSubset = getGroupSubset(
                    input.dfResults,
                    input.strGroupSubset
                );

                const updatedResults = input.dfResults.filter((d) =>
                    groupSubset.includes(d.GroupID)
                );

                instance.updateTable(updatedResults);

                // Explain the comparison risk score when detail is supplied.
                cleanupDetail = addComparisonRiskDetail(el, input);

                // CSS cannot match on text, so zero flag counts get a class that
                // lets the stylesheet drop their pill. gsm.viz rebuilds the cells
                // on sort and subset changes, hence the observer.
                const tagZeroCounts = () => el.querySelectorAll(
                    'td.group-overview--nRedFlags, td.group-overview--nAmberFlags'
                ).forEach((cell) => cell.classList.toggle(
                    'gsm-count-zero', cell.textContent.trim() === '0'));
                tagZeroCounts();
                countObserver = new MutationObserver(tagZeroCounts);
                countObserver.observe(el, { childList: true, subtree: true, characterData: true });
            },
            resize: function(width, height) {
            }
        };
    }
});
