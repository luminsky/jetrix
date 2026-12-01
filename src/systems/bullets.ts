import type { GameWorld } from '../game/world';
import { retain } from '../game/retain';
import { boxEntry } from '../physics/collision';
import { effectRandom } from '../render/effect-random';
import { ctx, glow, height, width } from '../render/canvas';
import { Enemy } from '../entities/enemy';
import { drawSprite } from '../render/sprites';

export interface Beam {
    x: number;
    y: number;
    start: number;
    end: number;
    age: number;
}

export interface Point {
    x: number;
    y: number;
}

interface PlasmaShot extends Point {
    vx: number;
    vy: number;
    angle: number;
    explosive: boolean;
}

export class Bullets {
    constructor(private readonly world: Pick<GameWorld, 'enemies'>) {}

    private beams: Beam[] = [];
    private plasma: PlasmaShot[] = [];
    private bursts: (Point & { life: number })[] = [];
    private arcs: { path: Point[]; life: number }[] = [];

    add(beam: Beam) {
        this.beams.push(beam);
    }

    launchPlasma(x: number, y: number, angle: number, explosive: boolean) {
        this.plasma.push({ x, y, vx: Math.cos(angle) * 18, vy: Math.sin(angle) * 18, angle, explosive });
    }

    discharge(from: Point, to: Point) {
        const path = [from];
        for (let i = 1; i < 8; i++) {
            path.push({
                x: from.x + (to.x - from.x) * i / 8 + (effectRandom() - 0.5) * 20,
                y: from.y + (to.y - from.y) * i / 8 + (effectRandom() - 0.5) * 29,
            });
        }
        this.arcs.push({ path: [...path, to], life: 11 });
    }

    clear() {
        this.beams = [];
        this.plasma = [];
        this.arcs = [];
        this.bursts = [];
    }

    update(playing: boolean) {
        retain(this.beams, beam => {
            if (beam.x + 50 < beam.end) beam.x += 50;
            return (beam.age -= 0.02) > 0;
        });
        retain(this.bursts, burst => --burst.life > 0);
        retain(this.arcs, arc => --arc.life > 0);
        if (!playing) {
            this.plasma.length = 0;
            return;
        }
        retain(this.plasma, shot => {
            let target: Enemy | undefined;
            let impactTime = Infinity;
            for (const unit of this.world.enemies.units) {
                const entry = this.plasmaEntry(shot, unit);
                if (entry < impactTime) {
                    impactTime = entry;
                    target = unit;
                }
            }
            if (target) {
                const x = shot.x + shot.vx * impactTime;
                const impactY = shot.y + shot.vy * impactTime;
                const remainingDY = (target.y - target.previousY) * (1 - impactTime);
                const y = Math.max(target.y, Math.min(target.y + target.height, impactY + remainingDY));
                target.hit(y, 2);
                if (shot.explosive) this.plasmaBurst(x, impactY, target);
                return false;
            }
            shot.x += shot.vx;
            shot.y += shot.vy;
            return shot.x <= width + 35 && shot.y >= -20 && shot.y <= height + 20;
        });
    }

    // Find the first point where the shot's path enters an enemy's bounds this tick.
    private plasmaEntry(shot: PlasmaShot, unit: Enemy) {
        const radius = 5;
        return boxEntry(shot.x, shot.y, shot.vx - (unit.x - unit.previousX), shot.vy - (unit.y - unit.previousY),
            unit.previousX - radius, unit.previousY - radius,
            unit.previousX + unit.width + radius, unit.previousY + unit.height + radius);
    }

    private plasmaBurst(x: number, y: number, directTarget: Enemy) {
        this.bursts.push({ x, y, life: 16 });
        for (const unit of this.world.enemies.units) {
            if (unit === directTarget) continue;
            const closestX = Math.max(unit.x, Math.min(unit.x + unit.width, x));
            const closestY = Math.max(unit.y, Math.min(unit.y + unit.height, y));
            if (Math.hypot(closestX - x, closestY - y) <= 84) unit.hit(closestY);
        }
    }

    snapshot() {
        return { beams: this.beams, plasma: this.plasma, arcs: this.arcs, bursts: this.bursts };
    }

    applySnapshot(snapshot: ReturnType<Bullets['snapshot']>) {
        this.beams = snapshot.beams;
        this.plasma = snapshot.plasma;
        this.arcs = snapshot.arcs;
        this.bursts = snapshot.bursts;
    }

    render() {
        ctx.save();
        for (const beam of this.beams) {
            const intensity = Math.floor(beam.age * 70);
            const color = `rgba(255,${intensity},${intensity},${beam.age.toFixed(2)})`;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1 + intensity / 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(beam.x, beam.y);
            ctx.lineTo(beam.end, beam.y);
            ctx.stroke();
            glow(color, '#ff000000', beam.start, beam.y, Math.max(2, intensity * 2));
        }

        ctx.restore();

        for (const { x, y, angle } of this.plasma) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            glow('#9fff87', '#08ff3b00', -3, 0, 32);
            drawSprite(ctx, 'plasma', -12, -3, 18, 6);
            ctx.restore();
        }

        ctx.save();
        for (const { x, y, life } of this.bursts) {
            const progress = 1 - life / 16;
            ctx.globalAlpha = life / 16;
            ctx.strokeStyle = '#aaff70';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(x, y, 14 + 70 * progress, 0, Math.PI * 2);
            ctx.stroke();
            glow('#8bff85', '#08ff3b00', x, y, 55 + 80 * progress);
        }
        for (const { path, life } of this.arcs) {
            ctx.globalAlpha = life / 11;
            ctx.beginPath();
            ctx.moveTo(path[0].x, path[0].y);
            for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
            ctx.strokeStyle = '#16bdff';
            ctx.lineWidth = 7;
            ctx.stroke();
            ctx.strokeStyle = '#d4ffff';
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        ctx.restore();
    }
}
