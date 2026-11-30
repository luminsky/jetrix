import { bossSpread, singleShot } from './enemy-fire';
import type { Player } from './player';
import { effects } from './preferences';
import { drawSprite } from './sprites';
import { ctx, enemyFire, explosions, glow, height, nodes, crewImpact, nearestPilot, score, sounds, width } from '../main';

const ships = {
    fighter: { width: 100, height: 70, speed: 5, hull: 1, points: 10 },
    scout: { width: 70, height: 42, speed: 7, hull: 1, points: 20 },
    interceptor: { width: 84, height: 48, speed: 4, hull: 1, points: 30 },
    escort: { width: 65, height: 52, speed: 6, hull: 1, points: 15 },
    boss: { width: 196, height: 168, speed: 5, hull: 8, points: 200 },
    cruiser: { width: 120, height: 72, speed: 3, hull: 3, points: 45 },
};

type ShipType = keyof typeof ships;

const bossImpactDuration = 18;
type FlightPattern = 'convoy' | 'pincer' | 'sweep';
const flightPatterns: FlightPattern[] = ['convoy', 'pincer', 'sweep'];
const formationProfiles = {
    convoy: { type: 'scout', speed: 6.1, slots: [-1, 0, 1] },
    pincer: { type: 'fighter', speed: 5.4, slots: [-1, 1] },
    sweep: { type: 'interceptor', speed: 5.1, slots: [-1, 0, 1] },
} as const;

export function isShipType(value: unknown): value is ShipType {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ships, value);
}

export function isFlightPattern(value: unknown): value is FlightPattern {
    return flightPatterns.some(pattern => pattern === value);
}

export class Enemy {
    static units = new Set<Enemy>();
    static spawnIn = 35;
    private static nextId = 1;
    private static remoteUnits = new Map<number, Enemy>();

    x = width;
    previousX = width;
    previousY: number;
    y: number;
    width: number;
    height: number;
    private hull: number;
    private age = 0;
    private attack = -1;
    private aimAngle?: number;
    private trackedPilot?: Player;
    private readonly spawnScore = score.count;
    private jammed = 0;
    private leader?: Enemy;
    private reinforcement = false;
    private wing: { offset: number; guard?: Enemy; respawnIn: number }[] = [];
    private formationOffset = 0;
    private formation?: { pattern: FlightPattern; slot: number; direction: number };
    private shieldHit?: { life: number; offsetY: number };
    private hitFlash = 0;
    private bossImpact?: { life: number; offsetY: number };
    private spawnY: number;
    private ship: typeof ships[ShipType];

    constructor(private type: ShipType, y: number, private readonly id = Enemy.nextId++) {
        this.ship = ships[type];
        this.width = this.ship.width;
        this.height = this.ship.height;
        this.hull = this.ship.hull;
        this.previousY = y;
        this.spawnY = y;
        this.y = y;
        if (type === 'boss') this.wing = [-1, 1].map(offset => ({ offset, respawnIn: 0 }));
    }

    static reset() {
        this.units.clear();
        this.remoteUnits.clear();
        this.spawnIn = 35;
    }

    static trySpawn(wave: number, group: number) {
        if (--this.spawnIn > 0) return false;

        if (wave % 3 === 0 && group === 0) {
            this.units.add(new Enemy('boss', (height - ships.boss.height) / 2));
        } else if (wave > 1 && group % 4 === 0) {
            this.spawnCruiserEscort();
        } else if ((wave === 1 && group === 3) || (wave > 1 && group % 2 === 1)) {
            this.spawnFlightPattern(wave === 1 ? 'convoy' :
                flightPatterns[(wave + Math.floor(group / 2)) % flightPatterns.length]);
        } else {
            const roll = Math.random();
            const type = wave > 1 && roll < 0.21 ? 'cruiser' :
                roll < 0.42 && (wave > 1 || group >= 2) ? 'interceptor' :
                roll < 0.7 ? 'scout' : 'fighter';
            this.units.add(new Enemy(type, Math.random() * (height - ships[type].height)));
        }

        this.spawnIn = Math.max(32, 83 - wave * 4) + Math.random() * 18;
        return true;
    }

    private static spawnCruiserEscort() {
        const y = 100 + Math.random() * (height - 272);
        const cruiser = new Enemy('cruiser', y);
        cruiser.x += 106;
        this.units.add(cruiser);
        for (const offset of [-54, 54]) {
            const escort = new Enemy('escort', y + offset);
            escort.leader = cruiser;
            escort.formationOffset = offset;
            this.units.add(escort);
        }
    }

    private static spawnFlightPattern(pattern: FlightPattern) {
        const { type, slots } = formationProfiles[pattern];
        const center = height * (0.36 + Math.random() * 0.28);
        const direction = Math.random() < 0.5 ? -1 : 1;
        for (const slot of slots) {
            const unit = new Enemy(type, center - ships[type].height / 2);
            unit.formation = { pattern, slot, direction };
            unit.y = unit.formationY();
            if (pattern === 'convoy') unit.x += (slot + 1) * 86;
            if (pattern === 'sweep') unit.x += Math.abs(slot) * 95;
            this.units.add(unit);
        }
    }

    static moveAll() {
        for (const unit of this.units) {
            unit.previousX = unit.x;
            unit.previousY = unit.y;
            unit.update();
        }
    }

    static resolveContacts() {
        let hit: { x: number; y: number } | undefined;
        for (const unit of this.units) {
            if (unit.x + unit.width <= 0) {
                this.units.delete(unit);
                hit = hit || { x: 0, y: unit.y + unit.height / 2 };
                continue;
            }
            const impact = crewImpact(unit.previousX, unit.previousY, unit.width, unit.height,
                unit.x - unit.previousX, unit.y - unit.previousY);
            if (impact) {
                if (unit.type !== 'boss') unit.destroy();
                hit = impact;
            }
        }
        return hit;
    }

    static snapshot() {
        return Array.from(this.units, unit => ({
            id: unit.id, type: unit.type, x: unit.x, y: unit.y, age: unit.age, attack: unit.attack,
            aimAngle: unit.aimAngle, hull: unit.hull, hitFlash: unit.hitFlash, jammed: unit.jammed,
            bossImpact: unit.bossImpact, shieldHit: unit.shieldHit, formation: unit.formation,
        }));
    }

    static applySnapshot(snapshot: ReturnType<typeof Enemy.snapshot>, fraction = 1, smooth = false) {
        this.units.clear();
        for (const data of snapshot) {
            const existing = this.remoteUnits.get(data.id);
            const unit = existing?.type === data.type ? existing : new Enemy(data.type, data.y, data.id);
            const blend = smooth && unit === existing;
            unit.previousX = blend ? unit.previousX + (unit.x - unit.previousX) * fraction : data.x;
            unit.previousY = blend ? unit.previousY + (unit.y - unit.previousY) * fraction : data.y;
            unit.x = data.x;
            unit.age = data.age;
            unit.attack = data.attack;
            unit.aimAngle = data.aimAngle;
            unit.hull = data.hull;
            unit.hitFlash = data.hitFlash;
            unit.jammed = data.jammed;
            unit.bossImpact = data.bossImpact;
            unit.shieldHit = data.shieldHit;
            unit.formation = data.formation;
            this.units.add(unit);
            if (data.id !== undefined) this.remoteUnits.set(data.id, unit);
        }
        for (const [id, unit] of this.remoteUnits) {
            if (!this.units.has(unit)) this.remoteUnits.delete(id);
        }
    }

    static renderAll(fraction = 1) {
        for (const unit of this.units) {
            const x = unit.previousX + (unit.x - unit.previousX) * fraction;
            const y = unit.previousY + (unit.y - unit.previousY) * fraction;
            if (x > width + 40) continue;
            ctx.save();
            ctx.translate(Math.round(x) - Math.round(unit.x), Math.round(y) - Math.round(unit.y));
            if (effects.ships) {
                const bob = Math.round(Math.sin(unit.age / 13 + unit.spawnY / 31) * 2);
                ctx.translate(0, bob);
                unit.renderExhaust();
            }
            unit.render();
            if (unit.jammed > 0 && unit.jammed % 8 < 5) {
                ctx.fillStyle = '#82f6ff';
                ctx.fillRect(unit.x + unit.width * 0.26, unit.y + unit.height * 0.25, 12, 4);
                ctx.fillRect(unit.x + unit.width * 0.61, unit.y + unit.height * 0.72, 9, 4);
            }
            ctx.restore();
        }
    }

    private update() {
        if (this.shieldHit && --this.shieldHit.life === 0) this.shieldHit = undefined;
        if (this.bossImpact && --this.bossImpact.life === 0) this.bossImpact = undefined;
        if (this.jammed > 0 && --this.jammed % 3 !== 0) return;
        this.age++;
        this.hitFlash = Math.max(0, this.hitFlash - 1);
        if (this.type === 'boss') {
            const station = width - this.width - 38;
            this.x = Math.max(station, this.x - this.ship.speed);
            if (this.x === station) {
                this.attack = (this.attack + 1) % 190;
                this.y = (height - this.height) / 2 + Math.sin(this.age / 68) * (height * 0.22);
                if (this.attack === 38) this.lockAim(this.weakPoint);
                if (this.attack === 68) {
                    enemyFire.volley(this.x, this.weakPoint, this.aimAngle, bossSpread);
                    this.aimAngle = undefined;
                }
            }
            this.maintainWing();
            return;
        }
        if (this.leader && Enemy.units.has(this.leader)) {
            if (this.leader.type === 'boss') {
                this.x = Math.max(this.leader.x - 75, this.x - 9);
                this.y = this.bossWingY();
            } else {
                this.x = this.leader.x - 100;
                this.y = this.leader.y + 10 + this.formationOffset * Math.cos(this.age / 36);
            }
            return;
        }

        if (this.formation) {
            const { pattern } = this.formation;
            const surge = pattern === 'sweep' ? Math.max(0, Math.sin(this.age / 27)) * 3.8 : 0;
            this.y = this.formationY();
            this.x -= formationProfiles[pattern].speed + surge + Math.min(3, this.spawnScore / 200);
            return;
        }

        let speed = this.ship.speed + Math.min(4, this.spawnScore / 150);

        if (this.type === 'scout') {
            this.y = this.spawnY + Math.sin(this.age / 12) * 64;
        } else if (this.type === 'interceptor') {
            if (this.age < 65) {
                if (!this.trackedPilot) this.trackedPilot = nearestPilot(this.x, this.targetY);
                const offset = this.trackedPilot.y + (this.trackedPilot.height - this.height) / 2 - this.y;
                this.y += Math.max(-3, Math.min(3, offset));
            } else if (this.age >= 85) {
                speed += 8;
            }
        }

        this.y = Math.max(0, Math.min(height - this.height, this.y));
        this.x -= speed;
        if (this.type === 'cruiser' && this.x < width * 0.8 && this.attack < 36) {
            this.attack++;
            if (this.attack === 0) this.lockAim(this.targetY);
            if (this.attack === 36) {
                enemyFire.volley(this.x, this.targetY, this.aimAngle, singleShot);
                this.aimAngle = undefined;
            }
        }
    }

    private lockAim(y: number) {
        const target = nearestPilot(this.x, y);
        this.aimAngle = Math.atan2(target.y + target.height / 2 - y, target.x + target.width / 2 - this.x);
    }

    private formationY() {
        const { pattern, slot, direction } = this.formation;
        let offset: number;
        if (pattern === 'convoy') {
            offset = 82 * Math.sin(this.age / 23 - slot * 0.68);
        } else if (pattern === 'pincer') {
            offset = slot * (89 + Math.cos(this.age / 24) * 51);
        } else {
            offset = slot * 76 + direction * 117 * Math.sin(this.age / 37);
        }
        return Math.max(0, Math.min(height - this.height, this.spawnY + offset));
    }

    private maintainWing() {
        for (const slot of this.wing) {
            if (slot.guard && Enemy.units.has(slot.guard)) continue;
            if (slot.respawnIn > 0 && --slot.respawnIn > 0) continue;

            const guard = new Enemy('escort', this.y);
            guard.leader = this;
            guard.formationOffset = slot.offset;
            guard.reinforcement = Boolean(slot.guard);
            guard.x = slot.guard ? this.x + this.width - 20 : this.x - 75;
            guard.y = guard.bossWingY();
            Enemy.units.add(guard);
            slot.guard = guard;
            slot.respawnIn = 42;
        }
    }

    private bossWingY() {
        const center = this.leader.y + (this.leader.height - this.height) / 2;
        const offset = this.formationOffset * (93 + Math.sin(this.age / 24) * 13);
        return Math.max(0, Math.min(height - this.height, center + offset));
    }

    private renderExhaust() {
        const x = this.x + this.width - 4;
        const length = 10 + Math.floor((1 + Math.sin(this.age * 0.49)) * 7);
        const vents = this.type === 'boss' || this.type === 'cruiser' ? [0.34, 0.66] : [0.5];
        for (const vent of vents) {
            const y = this.y + this.height * vent;
            ctx.fillStyle = '#551f60';
            ctx.fillRect(Math.round(x), Math.round(y) - 4, length, 8);
            ctx.fillStyle = '#e66cbb';
            ctx.fillRect(Math.round(x), Math.round(y) - 2, Math.ceil(length * 0.55), 4);
        }
    }

    private render() {
        if (this.aimAngle !== undefined) {
            const boss = this.type === 'boss';
            const y = boss ? this.weakPoint : this.targetY;
            ctx.save();
            ctx.setLineDash([5, 7]);
            ctx.strokeStyle = '#ffd084';
            ctx.globalAlpha = 0.4 + 0.6 * (boss ? (this.attack - 38) / 30 : this.attack / 36);
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (const offset of boss ? bossSpread : singleShot) {
                const angle = this.aimAngle + offset;
                ctx.moveTo(this.x, y);
                ctx.lineTo(this.x + Math.cos(angle) * 140, y + Math.sin(angle) * 140);
            }
            ctx.stroke();
            ctx.restore();
        }
        if (this.type === 'boss') {
            this.renderBoss();
            return;
        }

        const x = Math.round(this.x);
        const y = Math.round(this.y);
        const charging = this.formation?.pattern === 'sweep' ? Math.sin(this.age / 27) > 0.62 :
            this.type === 'interceptor' && this.age >= 65 && this.age < 85;
        if (this.hitFlash || charging) ctx.filter = 'brightness(1.65)';
        drawSprite(ctx, this.type, x, y, this.width, this.height);
        ctx.filter = 'none';

        if (charging) {
            ctx.fillStyle = '#fff3c2';
            ctx.fillRect(x + 10, y + this.height / 2 - 2, 8, 4);
            if (!this.formation) {
                const length = 10 + (this.age - 65) * 1.5;
                ctx.fillRect(x - length - 2, y + this.height / 2 - 1, length, 2);
            }
        }
        if (this.type === 'cruiser') {
            for (let i = 0; i < this.ship.hull; i++) {
                ctx.fillStyle = i < this.hull ? '#c592f6' : '#302143';
                ctx.fillRect(x + 43 + i * 12, y - 6, 8, 3);
            }
        }
    }

    private get exposed() {
        return this.attack >= 68 && this.attack < 152;
    }

    private get weakPoint() {
        return this.y + this.height * (this.hull > 4 ? 0.31 : 0.69);
    }

    private renderBoss() {
        const impact = this.bossImpact;
        const age = impact ? bossImpactDuration - impact.life : bossImpactDuration;
        const recoil = effects.ships && age < 10 ? Math.round(Math.sin(age * Math.PI / 10) * 8) : 0;
        const x = this.x + recoil;
        ctx.save();
        if (age < 5) ctx.filter = 'brightness(' + (1.85 - age * 0.15) + ')';
        drawSprite(ctx, 'boss', Math.round(x), Math.round(this.y), this.width, this.height);
        ctx.restore();

        this.renderBossShield(x + 19);
        if (impact && effects.explosions) this.renderBossImpact(x + 30, this.y + impact.offsetY, age);

        for (let i = 0; i < this.ship.hull; i++) {
            ctx.fillStyle = i < this.hull ? '#ff87bd' : '#3b264e';
            ctx.fillRect(x + 19 + i * 20, this.y - 14, 15, 5);
        }
    }

    private renderBossShield(x: number) {
        const y = this.y + this.height / 2;
        const ry = this.height * 0.52;
        const pulse = effects.ships ? Math.sin(this.age / 7) * 2 : 0;
        const rx = 52 + pulse;
        const charging = this.attack >= 38 && this.attack < 68;
        const color = this.exposed ? '#82d9ff85' : charging ? '#fc86d3' : '#81ddff';
        const start = Math.PI * 0.55;
        const end = Math.PI * 1.45;
        const angleAt = (offset: number) => Math.PI - Math.asin(Math.max(-0.97, Math.min(0.97, offset / ry)));
        const gapStart = angleAt(this.weakPoint - y + 21);
        const gapEnd = angleAt(this.weakPoint - y - 21);

        ctx.save();
        ctx.strokeStyle = color;
        ctx.shadowBlur = 9;
        ctx.shadowColor = color;
        ctx.lineWidth = this.exposed ? 2 : 3;
        ctx.beginPath();
        if (this.exposed) {
            ctx.ellipse(x, y, rx, ry, 0, start, gapStart);
            ctx.moveTo(x + rx * Math.cos(gapEnd), y + ry * Math.sin(gapEnd));
            ctx.ellipse(x, y, rx, ry, 0, gapEnd, end);
        } else {
            ctx.ellipse(x, y, rx, ry, 0, start, end);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        if (this.exposed) {
            const weakAngle = angleAt(this.weakPoint - y);
            glow('#ffdb8a93', '#ffdb8a00', x + rx * Math.cos(weakAngle), this.weakPoint, 28);
        }
        if (this.shieldHit) {
            const hitAngle = Math.max(start, Math.min(end, angleAt(this.shieldHit.offsetY)));
            const power = this.shieldHit.life / 10;
            ctx.globalAlpha = power;
            ctx.strokeStyle = '#e9fbff';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, 0, hitAngle - 0.12, hitAngle + 0.12);
            ctx.stroke();
        }
        ctx.restore();
    }

    private renderBossImpact(x: number, y: number, age: number) {
        const progress = age / bossImpactDuration;
        ctx.save();
        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = '#ffd88c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 6 + progress * 29, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
            const angle = i * Math.PI / 4 + 0.3;
            const distance = 8 + progress * (25 + (i % 3) * 8);
            ctx.fillStyle = i % 2 ? '#ff914d' : '#fff1a8';
            ctx.fillRect(Math.round(x + Math.cos(angle) * distance),
                Math.round(y + Math.sin(angle) * distance), 3, 3);
        }
        ctx.restore();
    }

    jam() {
        this.jammed = Math.max(this.jammed, 42);
    }

    get targetY() {
        return this.type === 'boss' && this.exposed ? this.weakPoint : this.y + this.height / 2;
    }

    hit(y: number, damage = 1) {
        if (this.type === 'boss') {
            if (!this.exposed || Math.abs(y - this.weakPoint) > 20) {
                this.shieldHit = { life: 10, offsetY: y - this.y - this.height / 2 };
                return false;
            }
            this.bossImpact = { life: bossImpactDuration, offsetY: y - this.y };
        }
        this.hull = Math.max(0, this.hull - damage);
        this.hitFlash = 5;
        if (this.hull === 0) {
            this.destroy();
            if (this.reinforcement) return true;
            score.up(this.ship.points);
            const tier = this.type === 'boss' || this.type === 'cruiser' ? this.type : 'standard';
            nodes.drop(this.x + this.width / 2, this.y + this.height / 2, tier);
        }
        return true;
    }

    private destroy() {
        Enemy.units.delete(this);
        if (this.type === 'boss') {
            for (const { guard } of this.wing) {
                if (guard && Enemy.units.has(guard)) guard.destroy();
            }
        }
        sounds.play('explosion');
        explosions.add(this.x + this.width / 2, this.y + this.height / 2, this.type === 'boss' ? 2.4 : 1);
    }
}
