export const ships = {
    fighter: { width: 100, height: 70, speed: 5, hull: 1, points: 10 },
    scout: { width: 70, height: 42, speed: 7, hull: 1, points: 20 },
    interceptor: { width: 84, height: 48, speed: 4, hull: 1, points: 30 },
    escort: { width: 65, height: 52, speed: 6, hull: 1, points: 15 },
    skimmer: { width: 62, height: 59, speed: 5, hull: 1, points: 25 },
    lancer: { width: 104, height: 76, speed: 4, hull: 2, points: 40 },
    orbiter: { width: 122, height: 82, speed: 4, hull: 3, points: 55 },
    arsenal: { width: 154, height: 94, speed: 2.6, hull: 4, points: 75 },
    bastion: { width: 216, height: 134, speed: 4, hull: 12, points: 300 },
    reaper: { width: 198, height: 144, speed: 6, hull: 10, points: 350 },
    boss: { width: 196, height: 168, speed: 5, hull: 8, points: 200 },
    cruiser: { width: 120, height: 72, speed: 3, hull: 3, points: 45 },
};

export type ShipType = keyof typeof ships;

export const bosses = ['boss', 'bastion', 'reaper'] as const;
export function bossForWave(wave: number) {
    return bosses[(Math.floor(wave / 3) - 1) % bosses.length];
}
export type FlightPattern = 'convoy' | 'pincer' | 'sweep' | 'braid';
export const flightPatterns: FlightPattern[] = ['convoy', 'pincer', 'sweep', 'braid'];
export const formationProfiles = {
    braid: { type: 'lancer', speed: 3.8, slots: [-1, 1] },
    convoy: { type: 'scout', speed: 6.1, slots: [-1, 0, 1] },
    pincer: { type: 'fighter', speed: 5.4, slots: [-1, 1] },
    sweep: { type: 'interceptor', speed: 5.1, slots: [-1, 0, 1] },
} as const;

export function isShipType(value: unknown): value is ShipType {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ships, value);
}

export function isFlightPattern(value: unknown): value is FlightPattern {
    return flightPatterns.some(pattern => pattern === value);
}
