import type { GameWorld } from '../game/world';
import { retain } from '../game/retain';
import { ctx, width, height } from '../render/canvas';

interface Bolt {
    x: number;
    y: number;
    vx: number;
    vy: number;
}

export const bossSpread = [-0.26, 0, 0.26] as const;
export const singleShot = [0] as const;

export class EnemyFire {
    constructor(private readonly world: Pick<GameWorld, 'crewImpact'>) {}

    private bolts: Bolt[] = [];

    volley(x: number, y: number, angle: number, offsets: readonly number[]) {
        for (const spread of offsets) {
            this.bolts.push({
                x, y, vx: Math.cos(angle + spread) * 9, vy: Math.sin(angle + spread) * 9,
            });
        }
    }

    update() {
        let hit: { x: number; y: number } | undefined;
        retain(this.bolts, bolt => {
            const impact = this.world.crewImpact(bolt.x - 6, bolt.y - 6, 12, 12, bolt.vx, bolt.vy);
            if (impact) {
                hit = impact;
                return false;
            }
            bolt.x += bolt.vx;
            bolt.y += bolt.vy;
            if (bolt.x < -10 || bolt.y < -10 || bolt.x > width + 10 || bolt.y > height + 10) return false;
            return true;
        });
        return hit;
    }

    get active() {
        return this.bolts.length > 0;
    }

    clear() {
        this.bolts = [];
    }

    snapshot() {
        return { bolts: this.bolts };
    }

    applySnapshot(snapshot: ReturnType<EnemyFire['snapshot']>) {
        this.bolts = snapshot.bolts;
    }

    render() {
        for (const { x, y } of this.bolts) {
            ctx.fillStyle = '#ff4586';
            ctx.fillRect(Math.round(x) - 8, Math.round(y) - 6, 16, 12);
            ctx.fillStyle = '#fff2ae';
            ctx.fillRect(Math.round(x) - 4, Math.round(y) - 3, 8, 6);
        }
    }
}
