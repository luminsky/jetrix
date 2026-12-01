import type { GameWorld } from '../game/world';
import { retain } from '../game/retain';
import type { Role } from '../net/coop';
import { ctx, glow, height, width } from '../render/canvas';
import { drawSprite } from '../render/sprites';

const lootThresholds = { standard: [0.61, 0.95], cruiser: [0.36, 0.75, 0.94], boss: [0.13, 0.39, 0.70, 0.91] };
export type LootTier = keyof typeof lootThresholds;

interface NodePickup {
    x: number;
    y: number;
    age: number;
    vx: number;
    vy: number;
    phase: number;
}

export class Nodes {
    constructor(private readonly world: Pick<GameWorld, 'nearestPilot' | 'crewShip' | 'collideWithCrew' | 'player'>) {}

    private pickups: NodePickup[] = [];
    private arrivals: { x: number; y: number; age: number; phase: number; pilot?: Role }[] = [];

    drop(x: number, y: number, tier: LootTier) {
        const roll = Math.random();
        const count = lootThresholds[tier].filter(threshold => roll >= threshold).length;
        if (!count) return;
        const heading = Math.random() * Math.PI * 2;
        for (let i = 0; i < count; i++) {
            const phase = heading + i * Math.PI * 2 / count;
            const speed = 2.1 + Math.random() * 4.2;
            this.pickups.push({
                x: Math.min(width - 9, Math.max(9, x)),
                y: Math.min(height - 9, Math.max(9, y)),
                age: 0,
                vx: Math.cos(phase) * speed,
                vy: Math.sin(phase) * speed,
                phase,
            });
        }
    }

    clear() {
        this.pickups = [];
        this.arrivals = [];
    }

    updateEffects() {
        retain(this.arrivals, effect => ++effect.age < 23);
    }

    update() {
        let collected = 0;
        retain(this.pickups, pickup => {
            pickup.age++;
            pickup.x += pickup.vx - 1.1;
            pickup.y += pickup.vy;
            pickup.vx *= 0.93;
            pickup.vy *= 0.93;

            if (pickup.x > width - 8) {
                pickup.x = width - 8;
                pickup.vx *= -0.6;
            }
            const boundedY = Math.max(8, Math.min(height - 8, pickup.y));
            if (boundedY !== pickup.y) {
                pickup.y = boundedY;
                pickup.vy *= -0.6;
            }
            if (this.world.player.upgrades.has('magnet')) {
                const target = this.world.nearestPilot(pickup.x, pickup.y);
                const dx = target.x + target.width / 2 - pickup.x;
                const dy = target.y + target.height / 2 - pickup.y;
                const distance = Math.hypot(dx, dy);
                if (distance > 0 && distance < 165) {
                    const pull = Math.min(9, distance) / distance;
                    pickup.x += dx * pull;
                    pickup.y += dy * pull;
                }
            }
            const y = this.orbY(pickup);
            const pilot = this.world.collideWithCrew(pickup.x - 9, y - 9, 18, 18);
            if (pilot) {
                collected++;
                this.arrivals.push({ x: pickup.x, y, age: 0, pilot, phase: pickup.phase });
                return false;
            }
            return pickup.x > -16 && pickup.age < 540;
        });
        return collected;
    }

    private orbY(pickup: NodePickup) {
        return pickup.y + Math.sin(pickup.age / 15 + pickup.phase) * 4;
    }

    snapshot() {
        return { pickups: this.pickups, arrivals: this.arrivals };
    }

    applySnapshot(snapshot: ReturnType<Nodes['snapshot']>) {
        this.pickups = snapshot.pickups;
        this.arrivals = snapshot.arrivals;
    }

    render() {
        ctx.save();
        for (const pickup of this.pickups) {
            const x = pickup.x;
            const y = this.orbY(pickup);
            ctx.globalAlpha = Math.min(1, (540 - pickup.age) / 45);
            glow('#31bfffbb', '#31bfff00', x, y, 31);
            drawSprite(ctx, 'node', Math.round(x) - 6, Math.round(y) - 6, 12, 12);
            ctx.fillStyle = '#bbf6ff';
            for (let i = 0; i < 4; i++) {
                const angle = pickup.phase + pickup.age * 0.09 + i * Math.PI / 2;
                const radius = 9 + 3 * Math.sin(pickup.age / 9 + i);
                const px = Math.round(x + Math.cos(angle) * radius);
                const py = Math.round(y + Math.sin(angle) * radius);
                ctx.fillRect(px, py, i % 2 ? 1 : 2, i % 2 ? 1 : 2);
            }
        }
        for (const arrival of this.arrivals) {
            const t = arrival.age / 23;
            const pull = 1 - (1 - t) ** 3;
            const ship = this.world.crewShip(arrival.pilot ?? 'host');
            const x = arrival.x + (ship.x + ship.width * 0.52 - arrival.x) * pull;
            const y = arrival.y + (ship.y + ship.height / 2 - arrival.y) * pull;
            ctx.globalAlpha = 1 - t;
            ctx.strokeStyle = '#81eaff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x, y, 7 + t * 26, 0, Math.PI * 2);
            ctx.stroke();
            glow('#d7fbff', '#3acaff00', x, y, 25 - t * 13);
            ctx.fillStyle = '#bdfaff';
            for (let i = 0; i < 5; i++) {
                const angle = arrival.phase + i * Math.PI * 2 / 5;
                const radius = 5 + t * 36;
                ctx.fillRect(Math.round(x + Math.cos(angle) * radius), Math.round(y + Math.sin(angle) * radius), 2, 2);
            }
        }
        ctx.restore();
    }
}
