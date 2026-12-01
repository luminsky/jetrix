import { ships, ShipType } from '../config/enemies';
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


interface Debris extends Spark {
    ship?: ShipType;
    section?: number;
}

export class Explosions {
    private debris: Debris[] = [];
    private sparks: Spark[] = [];
    private bursts: { x: number; y: number; size: number; life: number }[] = [];
    private flash = 0;

    clear() {
        this.debris = [];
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

    shedArmor(x: number, y: number, count: number, ship?: ShipType) {
        if (!effects.explosions) return;
        const excess = this.debris.length + count - 96;
        if (excess > 0) this.debris.splice(0, excess);
        for (let i = 0; i < count; i++) {
            const angle = (i + effectRandom()) * Math.PI * 2 / count;
            const speed = 2 + effectRandom() * 3;
            const duration = 60 + Math.floor(effectRandom() * 61);
            const plate = ship && i < 3;
            this.debris.push({
                x: plate ? x + (i - 1) * ships[ship].width / 3 : x, y,
                vx: plate ? (i - 1) * 3 : Math.cos(angle) * speed,
                vy: plate ? (i === 1 ? -2.4 : 1.7) : Math.sin(angle) * speed,
                size: 8 + Math.floor(effectRandom() * 9), duration, life: duration,
                ship: plate ? ship : undefined, section: plate ? i : undefined,
            });
        }
    }

    update() {
        this.flash *= 0.73;
        retain(this.bursts, burst => --burst.life > 0);
        retain(this.debris, part => {
            part.x += part.vx;
            part.y += part.vy;
            part.vx *= 0.982;
            part.vy *= 0.982;
            return --part.life > 0;
        });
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
        return { debris: this.debris, sparks: this.sparks.slice(-90), bursts: this.bursts, flash: this.flash };
    }

    applySnapshot(snapshot: ReturnType<Explosions['snapshot']>) {
        this.debris = snapshot.debris ?? [];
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
        for (const part of this.debris) {
            const age = part.duration - part.life;
            ctx.save();
            ctx.globalAlpha = Math.min(1, part.life / 18);
            ctx.translate(Math.round(part.x), Math.round(part.y));
            ctx.rotate(age * (part.section === 1 ? -0.025 : 0.035));
            if (part.ship) {
                const { width, height } = ships[part.ship];
                const slice = width / 3;
                ctx.beginPath();
                ctx.rect(-slice / 2, -height / 2, slice, height);
                ctx.clip();
                ctx.filter = age < 12 ? 'brightness(1.15)' : 'grayscale(.8) brightness(.48)';
                drawSprite(ctx, part.ship, -(part.section + 0.5) * slice, -height / 2, width, height);
            } else {
                const size = part.size;
                ctx.fillStyle = '#202634';
                ctx.beginPath();
                ctx.moveTo(-size / 2, -4);
                ctx.lineTo(size / 2, -2);
                ctx.lineTo(size / 4, 5);
                ctx.lineTo(-size / 2, 3);
                ctx.closePath();
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = age < 24 ? '#bd723a' : '#586779';
                ctx.stroke();
            }
            ctx.restore();
        }
        ctx.restore();
    }
}
