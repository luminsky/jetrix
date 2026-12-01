import { retain } from '../game/retain';
import { effectRandom } from './effect-random';
import { ctx, glow, height, width } from '../render/canvas';
import { effects } from '../services/preferences';
import { drawSprite } from './sprites';

interface Spark {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    duration: number;
    size: number;
}

const maxSparks = 256;
const fire = ['#641636', '#cc3624', '#ff7026', '#ffbd48', '#fff6b1'];

export class Explosions {
    private sparks: Spark[] = [];
    private bursts: { x: number; y: number; size: number; life: number }[] = [];
    private flash = 0;

    clear() {
        this.sparks = [];
        this.bursts = [];
        this.flash = 0;
    }

    add(x: number, y: number, size = 1) {
        this.bursts.push({ x, y, size, life: 14 });
        if (effects.flash) this.flash = Math.max(this.flash, Math.min(0.19, 0.10 * size));

        if (!effects.explosions) return;
        const count = Math.min(maxSparks, Math.round(38 * size));
        const excess = this.sparks.length + count - maxSparks;
        if (excess > 0) this.sparks.splice(0, excess);
        for (let i = 0; i < count; i++) {
            const angle = (i + effectRandom()) * 2 * Math.PI / count;
            const speed = 2 + effectRandom() * 9 * size;
            const duration = 16 + effectRandom() * 30;
            this.sparks.push({
                x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                life: duration, duration, size: 3 + Math.floor(effectRandom() * 5 * size),
            });
        }
    }

    update() {
        this.flash *= 0.73;
        retain(this.bursts, burst => --burst.life > 0);
        let alive = 0;
        for (const spark of this.sparks) {
            spark.x += spark.vx;
            spark.y += spark.vy;
            spark.vx *= 0.95;
            spark.vy *= 0.95;
            if (--spark.life > 0) this.sparks[alive++] = spark;
        }
        this.sparks.length = alive;
    }

    renderFlash() {
        if (!effects.flash || this.flash < 0.004) return;
        ctx.fillStyle = 'rgba(255, 123, 196, ' + this.flash + ')';
        ctx.fillRect(0, 0, width, height);
    }

    snapshot() {
        return { sparks: this.sparks.slice(-90), bursts: this.bursts, flash: this.flash };
    }

    applySnapshot(snapshot: ReturnType<Explosions['snapshot']>) {
        this.sparks = snapshot.sparks;
        this.bursts = snapshot.bursts;
        this.flash = snapshot.flash;
    }

    render() {
        ctx.save();
        for (const burst of this.bursts) {
            const energy = burst.life / 14;
            ctx.globalAlpha = energy;
            glow('#ffdf84', '#ff410000',
                burst.x, burst.y, (80 + (1 - energy) * 105) * burst.size);
        }
        ctx.restore();
        if (!effects.explosions) return;
        ctx.save();
        for (const burst of this.bursts) {
            const energy = burst.life / 14;
            const size = Math.round((23 + (1 - energy) * 47) * burst.size);
            ctx.globalAlpha = energy * 0.8;
            drawSprite(ctx, 'blast', Math.round(burst.x - size / 2), Math.round(burst.y - size / 2), size, size);
        }
        for (const spark of this.sparks) {
            const energy = spark.life / spark.duration;
            ctx.fillStyle = fire[Math.min(fire.length - 1, Math.floor(energy * fire.length))];
            ctx.globalAlpha = Math.min(1, energy * 3);
            const size = Math.max(2, Math.round(spark.size * (0.4 + energy * 0.6)));
            ctx.fillRect(Math.round(spark.x / 2) * 2, Math.round(spark.y / 2) * 2, size, size);
        }
        ctx.restore();
    }
}
