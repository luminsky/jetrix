import { ctx, collideWithCrew, player, width, height } from '../main';

interface Bolt {
    x: number;
    y: number;
    vx: number;
    vy: number;
}

export class EnemyFire {
    private bolts: Bolt[] = [];

    volley(x: number, y: number) {
        const angle = Math.atan2(player.y + player.height / 2 - y, player.x + player.width / 2 - x);
        for (const spread of [-0.26, 0, 0.26]) {
            this.bolts.push({
                x, y, vx: Math.cos(angle + spread) * 9, vy: Math.sin(angle + spread) * 9,
            });
        }
    }

    update() {
        let hit: { x: number; y: number } | undefined;
        this.bolts = this.bolts.filter(bolt => {
            bolt.x += bolt.vx;
            bolt.y += bolt.vy;
            if (bolt.x < -10 || bolt.y < -10 || bolt.x > width + 10 || bolt.y > height + 10) return false;
            if (collideWithCrew(bolt.x - 6, bolt.y - 6, 12, 12)) {
                hit = { x: bolt.x, y: bolt.y };
                return false;
            }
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
