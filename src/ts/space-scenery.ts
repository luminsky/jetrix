import { ctx, height, width } from '../main';
import { effects } from './preferences';
import { drawSprite } from './sprites';

const planetColors = [
    ['#72bfd2', '#355681', '#112542'],
    ['#e5a277', '#90536a', '#382138'],
    ['#9bd59d', '#4c786c', '#203742'],
    ['#b6a0df', '#584d81', '#201f43'],
];

const starColors = ['#afd8ff', '#ffc394', '#edb1dc'];

function texture(size: number, paint: (context: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    paint(canvas.getContext('2d'));
    return canvas;
}

function makePlanet(colors: string[], variant: number) {
    return texture(80, context => {
        const [light, middle, dark] = colors;
        const ringed = variant === 1 || variant === 3;
        const drawRing = (front: boolean) => {
            const start = front ? 0 : Math.PI;
            const end = start + Math.PI;
            context.lineWidth = 2.6;
            context.strokeStyle = front ? light + 'c9' : middle + 'e5';
            context.beginPath();
            context.ellipse(40, 42, 38, 12, -0.37, start, end);
            context.stroke();
            context.lineWidth = 1;
            context.strokeStyle = front ? light + '85' : middle + '99';
            context.beginPath();
            context.ellipse(40, 42, 34, 9, -0.37, start, end);
            context.stroke();
        };
        if (ringed) drawRing(false);
        context.save();
        context.beginPath();
        context.arc(40, 40, 27, 0, Math.PI * 2);
        context.clip();
        const shade = context.createRadialGradient(29, 26, 1, 37, 36, 35);
        shade.addColorStop(0, light);
        shade.addColorStop(0.52, middle);
        shade.addColorStop(1, dark);
        context.fillStyle = shade;
        context.fillRect(0, 0, 80, 80);
        context.translate(40, 40);
        context.rotate(-0.27);
        if (variant !== 2) {
            for (let band = -3; band <= 3; band++) {
                context.fillStyle = band % 2 ? light : dark;
                context.globalAlpha = 0.18 + Math.abs(band) * 0.035;
                context.fillRect(-44, 5 + band * 6, 88, 2 + Math.abs(band % 3));
            }
        } else {
            context.fillStyle = dark;
            context.globalAlpha = 0.32;
            for (const [x, y, r] of [[-9, -12, 6], [6, 3, 10], [-12, 11, 4], [16, -7, 3]]) {
                context.beginPath();
                context.ellipse(x, y, r, r * 0.63, 0.3, 0, Math.PI * 2);
                context.fill();
            }
        }
        context.restore();
        if (ringed) drawRing(true);
    });
}

function makeStar(color: string) {
    return texture(64, context => {
        const halo = context.createRadialGradient(32, 32, 0, 32, 32, 31);
        halo.addColorStop(0, color);
        halo.addColorStop(0.11, color + 'dd');
        halo.addColorStop(0.39, color + '41');
        halo.addColorStop(1, color + '00');
        context.fillStyle = halo;
        context.fillRect(0, 0, 64, 64);
        context.fillStyle = color + '9d';
        context.fillRect(30, 18, 4, 28);
        context.fillRect(20, 31, 24, 2);
        context.fillStyle = '#fff2e8';
        context.fillRect(29, 29, 6, 6);
    });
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
    texture: HTMLCanvasElement;
    x: number;
    y: number;
    size: number;
    depth: number;
    star: boolean;
}

const rockSprites = ['rockA', 'rockB', 'rockC'] as const;

export class SpaceScenery {
    private planets = planetColors.map(makePlanet);
    private stars = starColors.map(makeStar);
    private clouds = ['#705db6', '#509a9e', '#925a84'].map(makeCloud);
    private bodies: CelestialBody[] = [];
    private bodyCountdown = 0;
    private cloudTravel = 0;
    private fields = Array.from({ length: 2 }, (_, i) => Array.from({ length: i ? 10 : 16 }, (_, j) => ({
        x: Math.random() * 0.98,
        y: Math.random() - 0.5,
        size: 5 + Math.random() * 14,
        alpha: 0.075 + Math.random() * 0.12,
        sprite: rockSprites[(j + i) % rockSprites.length],
    })));
    private loneRocks = Array.from({ length: 4 }, (_, i) => ({
        offset: (i + Math.random() * 0.6) / 4,
        y: 0.12 + Math.random() * 0.76,
        size: 22 + Math.random() * 27,
        alpha: 0.27 + Math.random() * 0.20,
        speed: 0.52 + Math.random() * 0.36,
        sprite: rockSprites[i % rockSprites.length],
    }));
    private fieldTravel = 0;

    reset() {
        this.bodies = [];
        this.newSector(true);
    }

    resize(scaleX: number, scaleY: number) {
        for (const body of this.bodies) {
            body.x *= scaleX;
            body.y *= scaleY;
        }
    }

    update() {
        if (effects.nebula) this.cloudTravel += 0.31;
        if (effects.debris) this.fieldTravel += 1.05;
        if (!effects.bodies) return;

        for (let i = this.bodies.length - 1; i >= 0; i--) {
            const body = this.bodies[i];
            body.x -= 0.44 + body.depth * 1.12;
            if (body.x + body.size / 2 <= -70) this.bodies.splice(i, 1);
        }
        if (--this.bodyCountdown <= 0) this.newSector(false);
    }

    private newSector(initial: boolean) {
        const roll = Math.random();
        const count = roll < 0.26 ? 0 : roll < 0.65 ? 1 : roll < 0.94 ? 2 : 3;
        for (let i = 0; i < count && this.bodies.length < 3; i++) {
            const star = Math.random() < 0.37;
            const variants = star ? this.stars : this.planets;
            const depth = 0.2 + Math.random() * 0.75;
            const size = (star ? 32 : 67) + depth * (star ? 57 : 164);
            this.bodies.push({
                texture: variants[Math.floor(Math.random() * variants.length)],
                x: initial ? width * (i + 1) / (count + 1) : width + size + 115 * i,
                y: height * (0.14 + Math.random() * 0.72),
                size, depth, star,
            });
        }
        this.bodyCountdown = 900 + Math.round(Math.random() * 660);
    }

    render(offsetX: number, offsetY: number, age: number) {
        ctx.save();
        if (effects.nebula) {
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
                ctx.globalAlpha = 0.36 + body.depth * 0.25 + (body.star ? Math.sin(age / 25) * 0.075 : 0);
                ctx.drawImage(body.texture, Math.round(x - body.size / 2), Math.round(y - body.size / 2),
                    Math.round(body.size), Math.round(body.size));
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
