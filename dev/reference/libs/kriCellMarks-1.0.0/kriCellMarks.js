/**
 * Action status marks and score points for the KRI cells of a group overview
 * table. Every widget that draws such a table loads this one copy, so marks,
 * shading and their copy stay identical across reports.
 */
const gsmKriCellMarks = (function () {
    const INK = '#2f4a73';
    // Darker than INK so the number reads on the darkest tile (about 6.5:1).
    const NUMBER_INK = '#1b2d4a';
    const SHADE_LOW = [0xf2, 0xf4, 0xf6];
    const SHADE_HIGH = [0xa8, 0xb3, 0xc2];
    const DEFAULT_LABEL = 'Adjusted Risk Score';
    const ring = (inner, dash = '') =>
        `<circle cx="6" cy="6" r="4.9" fill="#fff" stroke="${INK}" stroke-width="1.3"${dash}/>${inner}`;
    const SHAPES = {
        closed: `<circle cx="6" cy="6" r="5.6" fill="${INK}"/>` +
            '<path d="M3.2 6.2 5.2 8.1 8.8 4.2" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
        open: ring(`<circle cx="6" cy="6" r="1.9" fill="${INK}"/>`),
        none: ring(`<path d="M2.9 9.1 9.1 2.9" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`),
        unaddressed: ring('', ' stroke-dasharray="1.4 1.7" stroke-linecap="round"')
    };
    const MARK_LABELS = [
        ['closed', 'Closed action'],
        ['open', 'Open action'],
        ['none', 'No action needed'],
        ['unaddressed', 'Not addressed in 90 days']
    ];
    // Literal colours: the reports that load this script define no CSS tokens.
    const CSS = `
td.gsm-cell-marked, td.gsm-points { position: relative; }
/* No offsets: the mark keeps its static place right after the flag icon and is nudged up onto its corner. */
svg.gsm-action-mark { position: absolute; width: 9px; height: 9px; margin: -4px 0 0 -3px; overflow: visible; pointer-events: none; }
td.gsm-points::before { content: ""; position: absolute; inset: 2px; border-radius: 5px; background: var(--gsm-points-color); }
/* keeps the icon above the tile; the mark is also a direct svg child and must stay absolute */
td.gsm-points > svg:not(.gsm-action-mark) { position: relative;
  /* White halo keeps the amber icon as readable on the darkest tile as on white. */
  filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff) drop-shadow(0 0 .5px #fff); }
.gsm-points-number { position: absolute; right: 2px; bottom: 1px; font-size: 9px; line-height: 1; color: ${NUMBER_INK}; font-weight: 600; }
.gsm-points-number-sample { color: ${NUMBER_INK}; font-weight: 600; }
.group-overview--action-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 18px; margin: 2px 0; }
.group-overview--action-controls label { max-width: 100%; min-width: 0; }
.group-overview--action-legend { display: flex; flex: 0 0 100%; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin: 0;
  /* one legend line even when empty, so turning a switch on does not move the table */
  min-height: 1.5em; }
.gsm-switch-field { display: inline-flex; align-items: center; gap: 6px; }
.group-overview--action-legend [role="listitem"] { display: inline-flex; align-items: center; gap: 4px; }
.group-overview--action-legend svg { width: 12px; height: 12px; }
.gsm-points-ramp { display: inline-block; width: 48px; height: 10px; border-radius: 3px;
  background: linear-gradient(90deg, #f2f4f6, #a8b3c2); }
/* Same look as the Repeat Measurements report's segmented toggles (rm.css .rm-seg). */
.gsm-points-switch { display: inline-flex; border: 1px solid #3C587F; border-radius: 16px; overflow: hidden; }
.gsm-points-switch button { border: none; background-color: #ffffff; color: #3C587F; font-size: 13px; padding: 3px 12px; cursor: pointer; }
.gsm-points-switch button + button { border-left: 1px solid #3C587F; }
.gsm-points-switch button[aria-pressed="true"] { background-color: #3C587F; color: #ffffff; }
.gsm-points-switch button:focus-visible { outline: 2px solid #3C587F; outline-offset: 2px; }
`;

    const injectCss = () => {
        if (document.getElementById('gsm-kri-cell-marks-css')) return;
        const style = document.createElement('style');
        style.id = 'gsm-kri-cell-marks-css';
        style.textContent = CSS;
        document.head.appendChild(style);
    };

    // One class says "this cell holds a mark or points", so the CSS needs no :has().
    const syncMarked = (cell) => cell.classList.toggle('gsm-cell-marked', Boolean(
        cell.querySelector(':scope > svg.gsm-action-mark, :scope > .gsm-points-number') ||
        cell.classList.contains('gsm-points')));

    // 'NA', '', null and undefined all mean no label.
    const scoreLabel = (label) => label && label !== 'NA' ? label : DEFAULT_LABEL;

    const markSvg = (state) => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 12 12');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('data-action-state', state);
        svg.innerHTML = SHAPES[state];
        return svg;
    };

    const toNumber = (value) => {
        const number = typeof value === 'number' ? value
            : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
        return Number.isFinite(number) ? number : null;
    };

    const formatPoints = (x) => {
        const number = toNumber(x);
        return number === null ? '' : String(Number(number.toPrecision(6)));
    };

    const pointsStep = (effectiveWeight) => {
        const weight = toNumber(effectiveWeight);
        return weight === null || weight <= 0 ? null : Math.min(1, Math.max(0, Math.log2(weight) / 5));
    };

    const shadeColor = (step) => {
        const t = Math.min(1, Math.max(0, toNumber(step) ?? 0));
        return `rgb(${SHADE_LOW.map((low, i) => Math.round(low + (SHADE_HIGH[i] - low) * t)).join(', ')})`;
    };

    return {
        markState(action, flag, recent) {
            if (recent) {
                const state = action && action.ActionState;
                return state === 'Closed Action' ? 'closed' : state === 'No Action' ? 'none' : 'open';
            }
            const value = toNumber(flag);
            return value !== null && value !== 0 ? 'unaddressed' : null;
        },

        drawMark(cell, state) {
            injectCss();
            const current = cell.querySelector(':scope > svg.gsm-action-mark');
            if (!SHAPES[state]) {
                if (current) current.remove();
                syncMarked(cell);
                return;
            }
            // Leaves an unchanged mark alone so a redraw does not churn the DOM.
            if (current && current.getAttribute('data-action-state') === state) return;
            const mark = markSvg(state);
            mark.classList.add('gsm-action-mark');
            if (current) current.replaceWith(mark);
            else cell.appendChild(mark);
            syncMarked(cell);
        },

        toNumber,
        formatPoints,
        pointsStep,
        shadeColor,

        pointsText(weight, effectiveWeight, total, label) {
            const max = toNumber(weight);
            const added = toNumber(effectiveWeight);
            if (max === null || max <= 0 || added === null) return '';
            const denominator = toNumber(total);
            const of = denominator !== null && denominator > 0 ? ` of ${formatPoints(denominator)}` : '';
            return added === 0
                ? `Excluded from ${scoreLabel(label)} (would add ${formatPoints(max)}${of} points)`
                : `Adds ${formatPoints(added)}${of} points`;
        },

        drawPoints(cell, effectiveWeight, mode) {
            injectCss();
            const step = mode === 'shade' || mode === 'both' ? pointsStep(effectiveWeight) : null;
            cell.classList.toggle('gsm-points', step !== null);
            if (step === null) cell.style.removeProperty('--gsm-points-color');
            else cell.style.setProperty('--gsm-points-color', shadeColor(step));
            const text = (mode === 'numbers' || mode === 'both') && pointsStep(effectiveWeight) !== null
                ? formatPoints(effectiveWeight) : '';
            const number = cell.querySelector(':scope > .gsm-points-number');
            if (!text) {
                if (number) number.remove();
            } else if (number) {
                if (number.textContent !== text) number.textContent = text;
            } else {
                const span = document.createElement('span');
                span.className = 'gsm-points-number';
                span.textContent = text;
                cell.appendChild(span);
            }
            syncMarked(cell);
        },

        controls({ hasActions, hasPoints, label, onChange }) {
            injectCss();
            const name = scoreLabel(label);
            // Both start off so the table opens with flag icons only. Off on the
            // points switch keeps the last mode, which callers ignore while points is false.
            const state = { actions: false, points: false, mode: 'shade' };
            const element = document.createElement('div');
            element.className = 'group-overview--action-controls';
            const legend = document.createElement('div');
            legend.className = 'group-overview--action-legend';
            legend.setAttribute('role', 'list');
            legend.setAttribute('aria-label', 'KRI cell legend');

            const switches = [];
            const segmented = (text, options, isPressed, onPick) => {
                const field = document.createElement('span');
                field.className = 'gsm-switch-field';
                const caption = document.createElement('span');
                caption.className = 'gsm-switch-label';
                caption.textContent = text;
                const group = document.createElement('div');
                group.className = 'gsm-points-switch';
                group.setAttribute('role', 'group');
                group.setAttribute('aria-label', text);
                options.forEach(([value, buttonText]) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = buttonText;
                    button.addEventListener('click', () => {
                        onPick(value);
                        render();
                        if (onChange) onChange();
                    });
                    switches.push([button, () => isPressed(value)]);
                    group.appendChild(button);
                });
                field.append(caption, group);
                element.appendChild(field);
            };
            if (hasActions) {
                segmented('Actions within 90 days', [[false, 'Off'], [true, 'On']],
                    (on) => state.actions === on, (on) => { state.actions = on; });
            }
            if (hasPoints) {
                segmented(`Points in ${name}`,
                    [['off', 'Off'], ['shade', 'Shading'], ['numbers', 'Numbers'], ['both', 'Both']],
                    (mode) => mode === 'off' ? !state.points : state.points && state.mode === mode,
                    (mode) => {
                        state.points = mode !== 'off';
                        if (state.points) state.mode = mode;
                    });
            }
            element.appendChild(legend);

            const item = (...content) => {
                const entry = document.createElement('span');
                entry.setAttribute('role', 'listitem');
                entry.append(...content);
                return entry;
            };
            const render = () => {
                switches.forEach(([button, isPressed]) =>
                    button.setAttribute('aria-pressed', String(isPressed())));
                const items = hasActions && state.actions
                    ? MARK_LABELS.map(([mark, text]) => item(markSvg(mark), text)) : [];
                if (hasPoints && state.points) {
                    const parts = [];
                    if (state.mode !== 'numbers') {
                        const ramp = document.createElement('span');
                        ramp.className = 'gsm-points-ramp';
                        ramp.setAttribute('aria-hidden', 'true');
                        parts.push('1 ', ramp, ' 32+');
                    }
                    if (state.mode !== 'shade') {
                        const sample = document.createElement('span');
                        sample.className = 'gsm-points-number-sample';
                        sample.textContent = '8';
                        parts.push(parts.length ? ' ' : '', sample);
                    }
                    items.push(item(`Points added to ${name} `, ...parts));
                }
                legend.replaceChildren(...items);
            };
            render();
            return { element, legend, state };
        }
    };
})();
