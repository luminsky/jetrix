export const visualEffects = {
    crt: 'CRT screen',
    grid: 'Pixel grid',
    space: 'Gas clouds & cosmic dust',
    debris: 'Asteroid fields',
    bodies: 'Planets and large stars',
    palette: 'Shifting space colors',
    parallax: 'Flight parallax',
    ships: 'Ship animation',
    explosions: 'Explosion particles',
    flash: 'Background flashes',
};

export type VisualEffect = keyof typeof visualEffects;

export function readPreference(key: string): string | null {
    try {
        return localStorage.getItem('jetrix.' + key);
    } catch {
        return null;
    }
}

export function writePreference(key: string, value: string) {
    try {
        localStorage.setItem('jetrix.' + key, value);
    } catch {
        // Preferences still apply on the current page.
    }
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const effectIds = Object.keys(visualEffects) as VisualEffect[];
export const effects = {} as Record<VisualEffect, boolean>;
for (const id of effectIds) {
    const fallback = !reduceMotion || id === 'crt' || id === 'grid' || id === 'space';
    let saved = readPreference('effect.' + id);
    if (id === 'space' && saved === null) {
        const previous = [readPreference('effect.dust'), readPreference('effect.nebula')];
        saved = previous.includes('off') ? 'off' : previous.includes('on') ? 'on' : null;
    }
    effects[id] = saved === 'on' || (saved !== 'off' && fallback);
}

export function setEffect(id: VisualEffect, enabled: boolean) {
    effects[id] = enabled;
    writePreference('effect.' + id, enabled ? 'on' : 'off');
}
