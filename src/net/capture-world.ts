import type { GameWorld } from '../game/world';
import type { Flight } from '../game/flight';
import { upgradeIds } from '../systems/upgrades';

export function captureWorld(game: GameWorld, flight: Flight, queuedSounds: string[]) {
    const { player, wingmate, enemies, nodes, enemyFire, explosions, bullets, upgradePickups, escortDrone, score } = game;
    return {
        tick: flight.flightTick, ships: [[player.x, player.y], [wingmate.x, wingmate.y]],
        models: [player.model, wingmate.model],
        hull: flight.hull, maxHull: flight.maxHull, wave: flight.wave, balance: flight.balance, score: score.count, shield: player.upgrades.has('shield'),
        upgrades: upgradeIds.reduce<Record<string, number>>((active, id) => {
            if (player.upgrades.has(id)) active[id] = player.upgrades.remaining(id);
            return active;
        }, {}),
        enemies: enemies.snapshot(), bullets: bullets.snapshot(), nodes: nodes.snapshot(),
        enemyFire: enemyFire.snapshot(), explosions: explosions.snapshot(),
        pickups: upgradePickups.snapshot(), drone: escortDrone.snapshot(), sounds: queuedSounds.splice(0),
    };
}

export type WorldSnapshot = ReturnType<typeof captureWorld>;
