import { ShipTilt } from '../render/ship-tilt';
import type { GameWorld } from '../game/world';
import { ctx, height, width } from '../render/canvas';
import { advancePilot } from '../physics/flight';
import { Weapon } from '../config/weapons';
import { Beam, Point } from '../systems/bullets';
import { Enemy } from './enemy';
import { Upgrades } from '../systems/upgrades';
import { effects } from '../services/preferences';
import { drawSprite, playerSprites } from '../render/sprites';

const exhaustFrames = [
    { sprite: 'flameA', width: 20, height: 11 },
    { sprite: 'flameB', width: 27, height: 13 },
    { sprite: 'flameC', width: 36, height: 14 },
] as const;

export class Player {
    private readonly tilt = new ShipTilt();
    x = 0;
    y = 0;
    previousX = 0;
    previousY = 0;
    width: number;
    height: number;
    gun: Weapon = 'laser';
    private animationAge = 0;
    model = 0;
    speed = 250;

    constructor(private readonly world: Pick<GameWorld, 'bullets' | 'sounds' | 'enemies'>, initialX: number, initialY: number, readonly upgrades = new Upgrades()) {
        this.width = 100;
        this.height = 70;
        this.x = initialX;
        this.y = initialY;
    }

    update(targetX: number, targetY: number) {
        this.previousX = this.x;
        this.previousY = this.y;
        advancePilot(this, targetX, targetY, width, height);
    }

    makeShot() {
        const center = this.y + this.height / 2;
        if (this.gun === 'plasma') {
            const angles = this.upgrades.has('triplePlasma') ? [-0.23, 0, 0.23] :
                this.upgrades.has('doublePlasma') ? [-0.15, 0.15] : [0];
            for (const angle of angles) {
                this.world.bullets.launchPlasma(this.x + this.width, center, angle, this.upgrades.has('plasmaBlast'));
            }
        } else if (this.gun === 'tesla') {
            this.fireTesla({ x: this.x + this.width, y: center });
        } else if (this.upgrades.has('twin')) {
            this.fireBeam(center - 15);
            this.fireBeam(center + 15);
        } else {
            this.fireBeam(center);
        }
        this.world.sounds.play(this.gun);
    }

    private fireBeam(y: number) {
        const x = this.x + this.width;
        const bullet: Beam = { x, y, start: x, end: width, age: 0.5 };
        let first: Enemy | undefined;
        let second: Enemy | undefined;
        const piercing = this.upgrades.has('piercing');
        for (const unit of this.world.enemies.units) {
            if (y < unit.y || y >= unit.y + unit.height || x >= unit.x + unit.width) continue;
            if (!first || unit.x < first.x) {
                second = first;
                first = unit;
            } else if (piercing && (!second || unit.x < second.x)) {
                second = unit;
            }
        }
        if (first) {
            if (!first.hit(y) || !piercing) bullet.end = Math.max(x, first.x);
            else if (second && this.world.enemies.units.has(second)) {
                second.hit(y);
                bullet.end = Math.max(x, second.x);
            }
        }
        this.world.bullets.add(bullet);
    }

    private fireTesla(origin: Point) {
        const struck = new Set<Enemy>();
        const relay = this.upgrades.has('teslaChain');
        const limit = relay ? 5 : 3;
        for (let i = 0; i < limit; i++) {
            const range = i === 0 ? 430 : relay ? 290 : 210;
            let distance = range;
            let target: Enemy | undefined;
            for (const unit of this.world.enemies.units) {
                if (struck.has(unit) || (i === 0 && unit.x + unit.width < origin.x)) continue;
                const gap = Math.hypot(unit.x - origin.x, unit.targetY - origin.y);
                if (gap < distance) {
                    target = unit;
                    distance = gap;
                }
            }
            if (!target) {
                if (i === 0) this.world.bullets.discharge(origin, { x: origin.x + 90, y: origin.y - 12 });
                break;
            }
            const endpoint = { x: target.x, y: target.targetY };
            this.world.bullets.discharge(origin, endpoint);
            struck.add(target);
            if (!target.hit(endpoint.y)) break;
            if (this.upgrades.has('teslaStun')) target.jam();
            origin = endpoint;
        }
    }

    animate() {
        this.animationAge++;
    }

    render(partner = false, shielded = this.upgrades.has('shield'), fraction = 1) {
        ctx.save();
        const x = this.previousX + (this.x - this.previousX) * fraction;
        const y = this.previousY + (this.y - this.previousY) * fraction;
        ctx.translate(Math.round(x) - this.x, Math.round(y) - this.y);
        if (effects.ships) this.tilt.apply(this.x + this.width / 2, this.y + this.height / 2, 1);
        if (effects.ships) ctx.translate(0, Math.round(Math.sin(this.animationAge / 13) * 3));
        if (shielded) this.renderShield();

        const flame = exhaustFrames[effects.ships ? Math.floor(this.animationAge / 4) % 3 : 0];
        const center = this.y + this.height / 2;
        ctx.globalAlpha = effects.ships ? 0.79 + Math.sin(this.animationAge / 2) * 0.18 : 0.8;
        drawSprite(ctx, flame.sprite, this.x - flame.width + 5, Math.round(center - flame.height / 2),
            flame.width, flame.height);
        ctx.globalAlpha = 1;
        if (partner) ctx.filter = 'hue-rotate(100deg)';
        drawSprite(ctx, playerSprites[this.model], this.x, this.y, this.width, this.height);
        if (partner) ctx.filter = 'none';
        if (effects.ships && this.animationAge % 50 < 21) {
            ctx.fillStyle = '#a4e9ff';
            ctx.fillRect(this.x + 37, this.y + 21, 4, 3);
        }
        ctx.restore();
    }
    private renderShield() {
        const x = this.x + this.width / 2;
        const y = this.y + this.height / 2;
        const pulse = effects.ships ? Math.sin(this.animationAge / 17) : 0;
        const rx = this.width * 0.57 + pulse * 1.6;
        const ry = this.height * 0.58 + pulse * 1.2;
        const sweep = effects.ships ? this.animationAge / 48 : -0.9;

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, -0.09, 0, Math.PI * 2);
        ctx.shadowColor = '#37ffcb';
        ctx.shadowBlur = 13;
        ctx.fillStyle = '#2ce9bd16';
        ctx.fill();
        ctx.strokeStyle = '#62ffdaa6';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.strokeStyle = '#d5fff5';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, -0.09, sweep, sweep + 0.72);
        ctx.stroke();
        ctx.strokeStyle = '#88ffe3';
        ctx.beginPath();
        ctx.ellipse(x, y, rx + 4, ry + 4, -0.09, sweep + Math.PI, sweep + Math.PI + 0.52);
        ctx.stroke();
        ctx.restore();
    }

}
