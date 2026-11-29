export const visualEffects = {
    crt: 'CRT screen',
    dust: 'Cosmic dust',
    debris: 'Asteroid fields',
    bodies: 'Planets and large stars',
    nebula: 'Gas clouds',
    palette: 'Shifting space colors',
    parallax: 'Flight parallax',
    ships: 'Ship animation',
    pickup: 'Node pickup animation',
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
    const fallback = !reduceMotion || id === 'crt' || id === 'dust';
    const saved = readPreference('effect.' + id);
    effects[id] = saved === 'on' || (saved !== 'off' && fallback);
}

export function setEffect(id: VisualEffect, enabled: boolean) {
    effects[id] = enabled;
    writePreference('effect.' + id, enabled ? 'on' : 'off');
}
