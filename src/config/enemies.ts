export const ships = {
    fighter: { width: 100, height: 70, speed: 5, hull: 1, points: 10 },
    scout: { width: 70, height: 42, speed: 7, hull: 1, points: 20 },
    interceptor: { width: 84, height: 48, speed: 4, hull: 1, points: 30 },
    escort: { width: 65, height: 52, speed: 6, hull: 1, points: 15 },
    boss: { width: 196, height: 168, speed: 5, hull: 8, points: 200 },
    cruiser: { width: 120, height: 72, speed: 3, hull: 3, points: 45 },
};

export type ShipType = keyof typeof ships;

export type FlightPattern = 'convoy' | 'pincer' | 'sweep';
export const flightPatterns: FlightPattern[] = ['convoy', 'pincer', 'sweep'];
export const formationProfiles = {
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
