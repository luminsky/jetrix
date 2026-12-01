import type { Grid } from '../render/foreground';
import { effectIds, effects, readPreference, setEffect, visualEffects, writePreference } from '../services/preferences';

export function bindDisplaySettings(grid: Grid, render: () => void, select: () => void, signal: AbortSignal) {
    const effectOptions = document.getElementById('effect-options');
    const crt = document.getElementById('crt');
    const gridOptions = document.createElement('fieldset');
    gridOptions.className = 'settings-group';
    const gridLegend = document.createElement('legend');
    gridLegend.textContent = 'Grid';
    gridOptions.append(gridLegend);
    effectOptions.append(gridOptions);

    for (const id of effectIds) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.name = id;
        input.checked = effects[id];
        input.addEventListener('change', () => {
            select();
            setEffect(id, input.checked);
            crt.hidden = !effects.crt;
            render();
        }, { signal });
        label.append(input, visualEffects[id]);
        (id === 'grid' ? gridOptions : effectOptions).append(label);
    }

    const gridPatterns = [
        { id: 'dot', label: 'Dot' },
        { id: 'cell', label: 'Cell' },
        { id: 'pix', label: 'Pixel' },
    ];
    const gridPatternLabel = document.createElement('label');
    const gridPattern = document.createElement('select');
    gridPattern.name = 'grid-pattern';
    for (const pattern of gridPatterns) {
        gridPattern.add(new Option(pattern.label, pattern.id));
    }
    const savedPattern = readPreference('effect.grid-pattern');
    gridPattern.value = gridPatterns.some(pattern => pattern.id === savedPattern) ? savedPattern : 'pix';
    gridPattern.addEventListener('change', () => {
        writePreference('effect.grid-pattern', gridPattern.value);
        if (grid.patterns.has(gridPattern.value)) grid.set(gridPattern.value);
        render();
    }, { signal });
    gridPatternLabel.append('Grid pattern', gridPattern);
    gridOptions.append(gridPatternLabel);

    for (const setting of [
        { key: 'grid-opacity', label: 'Grid opacity', defaultValue: '70', min: 0, max: 100, apply: (value: number) => { grid.opacity = value; } },
        { key: 'grid-scale', label: 'Grid size', defaultValue: '90', min: 50, max: 200, apply: (value: number) => grid.setScale(value) },
    ]) {
        const label = document.createElement('label');
        label.className = 'effect-range';
        const input = document.createElement('input');
        input.type = 'range';
        input.name = setting.key;
        input.min = String(setting.min);
        input.max = String(setting.max);
        input.step = '5';
        const saved = readPreference('effect.' + setting.key);
        input.value = saved && Number.isFinite(Number(saved)) ? saved : setting.defaultValue;

        const update = () => {
            setting.apply(input.valueAsNumber / 100);
            input.setAttribute('aria-valuetext', input.value + '%');
        };
        update();
        input.addEventListener('input', () => {
            update();
            writePreference('effect.' + setting.key, input.value);
            render();
        }, { signal });
        label.append(setting.label, input);
        gridOptions.append(label);
    }

    void Promise.all(gridPatterns.map(({ id }) => grid.load(id, './assets/img/' + id + 'pat.png'))).then(() => {
        if (signal.aborted) return;
        for (const option of Array.from(gridPattern.options)) option.disabled = !grid.patterns.has(option.value);
        const available = grid.patterns.has(gridPattern.value) ? gridPattern.value :
            gridPatterns.find(({ id }) => grid.patterns.has(id))?.id;
        gridPattern.disabled = !available;
        if (available) {
            gridPattern.value = available;
            grid.set(available);
        }
        render();
    });
    crt.hidden = !effects.crt;
    signal.addEventListener('abort', () => effectOptions.replaceChildren(), { once: true });
}
