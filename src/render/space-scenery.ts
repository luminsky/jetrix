import { effectRandom } from './effect-random';
import { ctx, height, width } from '../render/canvas';
import { effects } from '../services/preferences';
import { drawSprite, Sprite } from './sprites';

const planets = ['planet0', 'planet1', 'planet2', 'planet3', 'planet4', 'planet5'] as const;
const brightStars = ['star11', 'star12', 'star13', 'star14', 'star15', 'star16'] as const;

function texture(size: number, paint: (context: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    paint(canvas.getContext('2d'));
    return canvas;
}

function makeCloud(color: string, variant: number) {
    return texture(144, context => {
        for (let i = 0; i < 15; i++) {
            const x = 26 + i * 6.6;
            const y = 70 + Math.sin(i * 0.71 + variant) * 16;
            const r = 19 + (i * 7 % 23);
            const cloud = context.createRadialGradient(x, y, 0, x, y, r);
            cloud.addColorStop(0, color + '31');
            cloud.addColorStop(0.42, color + '19');
            cloud.addColorStop(1, color + '00');
            context.fillStyle = cloud;
            context.fillRect(x - r, y - r, r * 2, r * 2);
        }
    });
}

interface CelestialBody {
    sprite: Sprite;
    x: number;
    y: number;
    size: number;
    depth: number;
    star: boolean;
}

const rockSprites = ['asteroid0', 'asteroid1', 'asteroid2', 'asteroid3', 'asteroid4', 'asteroid5', 'asteroid6', 'asteroid7'] as const;

export class SpaceScenery {
    private clouds = ['#705db6', '#509a9e', '#925a84'].map(makeCloud);
    private bodies: CelestialBody[] = [];
    private bodyCountdown = 0;
    private cloudTravel = 0;
    private fields = Array.from({ length: 2 }, (_, i) => Array.from({ length: i ? 10 : 16 }, (_, j) => ({
        x: effectRandom() * 0.98,
        y: effectRandom() - 0.5,
        size: 5 + effectRandom() * 14,
        alpha: 0.075 + effectRandom() * 0.12,
        sprite: rockSprites[(j + i) % rockSprites.length],
    })));
    private loneRocks = Array.from({ length: 4 }, (_, i) => ({
        offset: (i + effectRandom() * 0.6) / 4,
        y: 0.12 + effectRandom() * 0.76,
        size: 22 + effectRandom() * 27,
        alpha: 0.27 + effectRandom() * 0.20,
        speed: 0.52 + effectRandom() * 0.36,
        sprite: rockSprites[i % rockSprites.length],
    }));
    private fieldTravel = 0;

    reset() {
        this.bodies = [];
        this.newSector(true);
    }

    update() {
        if (effects.space) this.cloudTravel += 0.31;
        if (effects.debris) this.fieldTravel += 1.05;
        if (!effects.bodies) return;

        for (let i = this.bodies.length - 1; i >= 0; i--) {
            const body = this.bodies[i];
            body.x -= body.depth;
            if (body.x + body.size / 2 <= -70) this.bodies.splice(i, 1);
        }
        if (--this.bodyCountdown <= 0) this.newSector(false);
    }

    private newSector(initial: boolean) {
        const roll = effectRandom();
        const count = roll < 0.26 ? 0 : roll < 0.65 ? 1 : roll < 0.94 ? 2 : 3;
        for (let i = 0; i < count && this.bodies.length < 3; i++) {
            const star = effectRandom() < 0.37;
            const variants = star ? brightStars : planets;
            const distanceVariation = effectRandom();
            const depth = star ? 0.06 + distanceVariation * 0.08 : 0.18 + distanceVariation * 0.24;
            const size = star ? 12 + distanceVariation * 24 : 54 + distanceVariation * 91;
            this.bodies.push({
                sprite: variants[Math.floor(effectRandom() * variants.length)],
                x: initial ? width * (i + 1) / (count + 1) : width + size + 115 * i,
                y: height * (0.14 + effectRandom() * 0.72),
                size, depth, star,
            });
        }
        this.bodies.sort((far, near) => far.depth - near.depth);
        this.bodyCountdown = 900 + Math.round(effectRandom() * 660);
    }

    render(offsetX: number, offsetY: number, age: number) {
        ctx.save();
        if (effects.space) {
            for (const [i, cloud] of this.clouds.entries()) {
                const span = width * 2.2;
                const x = (width * (0.53 + i * 0.63) - this.cloudTravel * (1 + i * 0.32)) % span;
                const position = (x + span) % span - width * 0.59 + offsetX * 0.2;
                const cloudWidth = width * (0.84 + 0.16 * i);
                if (position > width || position + cloudWidth < 0) continue;
                ctx.globalAlpha = 0.27 + i * 0.055;
                ctx.drawImage(cloud, position, height * (-0.13 + i * 0.27) + offsetY * 0.25,
                    cloudWidth, height * 0.59);
            }
        }
        if (effects.bodies) {
            for (const body of this.bodies) {
                const x = body.x + offsetX * body.depth * 0.56;
                const y = body.y + offsetY * body.depth * 0.56;
                if (x - body.size / 2 > width || x + body.size / 2 < 0) continue;
                ctx.globalAlpha = 0.29 + body.depth * 0.36 + (body.star ? Math.sin(age / 25) * 0.075 : 0);
                const bodyHeight = body.sprite === 'planet3' ? body.size * 0.65 : body.size;
                drawSprite(ctx, body.sprite, Math.round(x - body.size / 2), Math.round(y - bodyHeight / 2),
                    Math.round(body.size), Math.round(bodyHeight));
            }
        }
        if (effects.debris) {
            for (const rock of this.loneRocks) {
                const span = width + 210;
                const drift = span * rock.offset - this.fieldTravel * rock.speed;
                const x = (drift % span + span) % span - 100 + offsetX * 0.49;
                if (x > width || x + rock.size < 0) continue;
                ctx.globalAlpha = rock.alpha;
                const size = Math.round(rock.size);
                drawSprite(ctx, rock.sprite, Math.round(x), Math.round(height * rock.y + offsetY * 0.49), size, size);
            }
            for (const [i, field] of this.fields.entries()) {
                const fieldWidth = width * (0.52 + 0.12 * i);
                const circuit = width * 2.35 + fieldWidth;
                const drift = this.fieldTravel * (1 + i * 0.47);
                const origin = ((width * (0.22 + 1.3 * i) - drift) % circuit + circuit) % circuit - fieldWidth;
                const y = height * (i ? 0.74 : 0.29) + offsetY * 0.58;
                for (const rock of field) {
                    const x = origin + rock.x * fieldWidth + offsetX * 0.58;
                    if (x > width || x + rock.size < 0) continue;
                    ctx.globalAlpha = rock.alpha;
                    drawSprite(ctx, rock.sprite, Math.round(x), Math.round(y + rock.y * height * (i ? 0.30 : 0.39)),
                        Math.round(rock.size), Math.round(rock.size));
                }
            }
        }
        ctx.restore();
    }
}
