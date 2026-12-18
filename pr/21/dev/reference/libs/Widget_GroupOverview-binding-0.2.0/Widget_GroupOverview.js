HTMLWidgets.widget({
    name: 'Widget_GroupOverview',
    type: 'output',
    factory: function(el, width, height) {
        let cleanupDetail = null;
        return {
            renderValue: function(input) {
                if (cleanupDetail) cleanupDetail();
                el.querySelectorAll(':scope > .group-overview--scroll').forEach((frame) =>
                    frame.replaceWith(...frame.childNodes));
                el.querySelectorAll(':scope > table.group-overview, :scope > .group-overview--subset').forEach((node) =>
                    node.remove());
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
            },
            resize: function(width, height) {
            }
        };
    }
});
