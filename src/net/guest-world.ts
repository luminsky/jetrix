import type { Flight } from '../game/flight';
import type { GameWorld } from '../game/world';
import { tick } from '../game/clock';
import { validWorld } from './world-snapshot';
import { upgradeIds } from '../systems/upgrades';

export class GuestWorld {
    remoteShield = false;
    remoteUpgrades: Record<string, number> = {};

    constructor(private game: GameWorld, private flight: Flight,
        private interpolating: () => boolean, private updateHud: () => void) {}

    resetClock() {
        this.snapshotTick = undefined;
        this.stopBlending();
    }

    stopBlending() {
        this.blendDuration = 0;
    }

    private snapshotTick: number | undefined;
    private snapshotReceivedAt = 0;
    private blendDuration = 0;

    fraction(now: number) {
        if (!this.blendDuration || !this.interpolating()) return 1;
        return Math.max(0, Math.min(1, (now - this.snapshotReceivedAt) / this.blendDuration));
    }

    apply(world: unknown, hostPaused: boolean) {
        if (!validWorld(world)) return;
        if (this.snapshotTick !== undefined && world.tick !== undefined && world.tick <= this.snapshotTick) return;
        const now = performance.now();
        const fraction = this.fraction(now);
        const elapsedTicks = world.tick - this.snapshotTick;
        const smooth = elapsedTicks > 0 && elapsedTicks <= 6 && now - this.snapshotReceivedAt < 200 && !hostPaused;
        const { player, wingmate, score, enemies, bullets, nodes, enemyFire, explosions, upgradePickups, escortDrone, sounds } = this.game;
        const flight = this.flight;
        for (const [index, ship] of [player, wingmate].entries()) {
            const [x, y] = world.ships[index];
            ship.previousX = smooth ? ship.previousX + (ship.x - ship.previousX) * fraction : x;
            ship.previousY = smooth ? ship.previousY + (ship.y - ship.previousY) * fraction : y;
            if (world.models) ship.model = world.models[index];
            ship.x = x;
            ship.y = y;
        }
        this.snapshotTick = world.tick;
        this.snapshotReceivedAt = now;
        this.blendDuration = smooth ? elapsedTicks * tick : 0;
        const hudChanged = flight.hull !== world.hull || flight.maxHull !== world.maxHull || flight.wave !== world.wave ||
            flight.balance !== world.balance || this.remoteShield !== world.shield ||
            upgradeIds.some(id => this.remoteUpgrades[id] !== world.upgrades[id]);
        flight.hull = world.hull;
        flight.maxHull = world.maxHull;
        flight.wave = world.wave;
        flight.balance = world.balance;
        this.remoteShield = world.shield;
        this.remoteUpgrades = world.upgrades;
        score.set(world.score);
        enemies.applySnapshot(world.enemies, fraction, smooth);
        bullets.applySnapshot(world.bullets);
        nodes.applySnapshot(world.nodes);
        enemyFire.applySnapshot(world.enemyFire);
        explosions.applySnapshot(world.explosions);
        upgradePickups.applySnapshot(world.pickups);
        escortDrone.applySnapshot(world.drone);
        if (hudChanged) this.updateHud();
        for (const name of world.sounds) sounds.play(name);
    }
}
