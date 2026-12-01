import { effectRandom } from './effect-random';
import { ctx, height, width } from '../render/canvas';
import type { Player } from '../entities/player';
import { effects } from '../services/preferences';
import { SpaceScenery } from './space-scenery';

const palettes = [
    { edge: '#00000a', center: '#00001e', haze: '#4f56ba26' },
    { edge: '#03090a', center: '#09201a', haze: '#36966f29' },
    { edge: '#0c0410', center: '#220d25', haze: '#9a4d812d' },
    { edge: '#0a0609', center: '#241610', haze: '#a5624029' },
    { edge: '#02090e', center: '#09212a', haze: '#418d982b' },
];

const paletteRoute = [0, 1, 0, 2, 0, 3, 0, 4];
const segment = 900;
const blendTime = 345;
const cloudBands = [[0.29, 0.33, 0.54, 0.31], [0.71, 0.62, 0.4, 0.24]];

interface DriftParticle {
    x: number;
    y: number;
    speed: number;
    size: number;
    alpha: number;
}

function wrap(value: number, span: number) {
    return (value % span + span) % span;
}

export class Background {
    private gradients: CanvasGradient[] = [];
    private clouds: CanvasGradient[] = [];
    private stars: DriftParticle[] = [];
    private dust: DriftParticle[] = [];
    private scenery = new SpaceScenery();
    private age = 0;
    private offsetX = 0;
    private offsetY = 0;

    private get parallaxX() {
        return effects.parallax ? this.offsetX : 0;
    }

    private get parallaxY() {
        return effects.parallax ? this.offsetY : 0;
    }

    constructor(private player: Player) {
        this.resize();
        this.scenery.reset();
    }

    resize() {
        this.gradients = palettes.map(({ edge, center }) => {
            const gradient = ctx.createLinearGradient(0, 0, 0, height);
            gradient.addColorStop(0, edge);
            gradient.addColorStop(0.54, center);
            gradient.addColorStop(1, edge);
            return gradient;
        });
        this.clouds = palettes.map(({ haze }) => {
            const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
            cloud.addColorStop(0, haze);
            cloud.addColorStop(0.54, haze.slice(0, 7) + '12');
            cloud.addColorStop(1, haze.slice(0, 7) + '00');
            return cloud;
        });
        const stars = Math.min(140, Math.round(width * height / 13500));
        this.stars = Array.from({ length: stars }, () => this.particle(false));
        this.dust = Array.from({ length: Math.min(180, stars * 2) }, () => this.particle(true));
    }

    private particle(dust: boolean): DriftParticle {
        return {
            x: effectRandom() * width,
            y: effectRandom() * height,
            speed: dust ? 0.09 + effectRandom() * 0.58 : 0.45 + effectRandom() * 2.5,
            size: dust ? 1 + effectRandom() * 1.6 : 2 + effectRandom() * 3,
            alpha: dust ? 0.09 + effectRandom() * 0.24 : 0.26 + effectRandom() * 0.42,
        };
    }

    resetScene() {
        this.age = 0;
        this.scenery.reset();
    }

    update() {
        this.age++;
        const targetX = effects.parallax ? (0.5 - (this.player.x + this.player.width / 2) / width) * 100 : 0;
        const targetY = effects.parallax ? (0.5 - (this.player.y + this.player.height / 2) / height) * 70 : 0;
        this.offsetX += (targetX - this.offsetX) * 0.065;
        this.offsetY += (targetY - this.offsetY) * 0.065;
        for (const star of this.stars) star.x = wrap(star.x - star.speed * 1.24, width);
        if (effects.space) {
            for (const speck of this.dust) speck.x = wrap(speck.x - speck.speed * 1.24, width);
        }
        this.scenery.update();
    }

    private paintPalette(palette: number, alpha: number) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.gradients[palette];
        ctx.fillRect(0, 0, width, height);
        if (!effects.space) return;
        for (const [x, y, w, h] of cloudBands) {
            ctx.save();
            ctx.translate(width * x + this.parallaxX * 0.19, height * y + this.parallaxY * 0.19);
            ctx.rotate(-0.17);
            ctx.scale(width * w, height * h);
            ctx.fillStyle = this.clouds[palette];
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }
    }

    render() {
        const index = Math.floor(this.age / segment) % paletteRoute.length;
        const previous = paletteRoute[index];
        const next = paletteRoute[(index + 1) % paletteRoute.length];
        const progress = Math.max(0, (this.age % segment - segment + blendTime) / blendTime);
        const blend = progress * progress * (3 - 2 * progress);
        this.paintPalette(effects.palette ? previous : 0, 1);
        if (effects.palette && blend > 0) this.paintPalette(next, blend);

        this.scenery.render(this.parallaxX, this.parallaxY, this.age);
        if (effects.space) this.drawParticles(this.dust, '#b7aedb', 0.32);
        this.drawParticles(this.stars, '#b172ef', 0.84);
        ctx.globalAlpha = 1;
    }

    private drawParticles(particles: DriftParticle[], color: string, depth: number) {
        ctx.fillStyle = color;
        for (const particle of particles) {
            ctx.globalAlpha = particle.alpha;
            const parallax = depth * (0.4 + particle.speed / 3);
            const x = wrap(particle.x + this.parallaxX * parallax, width);
            const y = wrap(particle.y + this.parallaxY * parallax, height);
            ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(particle.size * (0.8 + particle.speed)), Math.round(particle.size));
        }
    }
}
