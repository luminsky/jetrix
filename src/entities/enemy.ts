import { ShipTilt } from '../render/ship-tilt';
import type { GameWorld } from '../game/world';
import { bossSpread, singleShot } from '../systems/enemy-fire';
import type { Player } from './player';
import { effects } from '../services/preferences';
import { drawSprite, bossSprites } from '../render/sprites';
import { ctx, glow, height, width } from '../render/canvas';
import { bossForWave, ships, ShipType, FlightPattern, flightPatterns, formationProfiles } from '../config/enemies';

const bossImpactDuration = 18;

type EnemyWorld = Pick<GameWorld, 'enemyFire' | 'explosions' | 'nodes' | 'crewImpact' | 'nearestPilot' | 'score' | 'sounds' | 'enemies'>;

export class EnemyFleet {
    readonly units = new Set<Enemy>();
    private spawnIn = 35;
    private nextId = 1;
    private remoteUnits = new Map<number, Enemy>();

    constructor(private world: EnemyWorld) {}

    create(type: ShipType, y: number, id = this.nextId++) {
        return new Enemy(this.world, type, y, id);
    }

    reset() {
        this.units.clear();
        this.remoteUnits.clear();
        this.spawnIn = 35;
    }

    trySpawn(wave: number, group: number) {
        if (--this.spawnIn > 0) return false;

        if (wave % 3 === 0 && group === 0) {
            const boss = bossForWave(wave);
            this.units.add(this.create(boss, (height - ships[boss].height) / 2));
        } else if (group % 4 === 2) {
            const raiders = ['skimmer', 'lancer', 'orbiter', 'arsenal'] as const;
            const type = raiders[(wave - 1 + Math.floor(group / 4)) % raiders.length];
            const y = Math.random() * (height - ships[type].height);
            this.units.add(this.create(type, y));
            if (type === 'skimmer') {
                const partner = this.create(type, height - ships[type].height - y);
                partner.x += 55;
                this.units.add(partner);
            }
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
            this.units.add(this.create(type, Math.random() * (height - ships[type].height)));
        }

        this.spawnIn = Math.max(32, 83 - wave * 4) + Math.random() * 18;
        return true;
    }

    private spawnCruiserEscort() {
        const y = 100 + Math.random() * (height - 272);
        const cruiser = this.create('cruiser', y);
        cruiser.x += 106;
        this.units.add(cruiser);
        for (const offset of [-54, 54]) {
            const escort = this.create('escort', y + offset);
            escort.follow(cruiser, offset);
            this.units.add(escort);
        }
    }

    private spawnFlightPattern(pattern: FlightPattern) {
        const { type, slots } = formationProfiles[pattern];
        const center = height * (0.36 + Math.random() * 0.28);
        const direction = Math.random() < 0.5 ? -1 : 1;
        for (const slot of slots) {
            const unit = this.create(type, center - ships[type].height / 2);
            unit.joinFormation(pattern, slot, direction);
            if (pattern === 'convoy') unit.x += (slot + 1) * 86;
            if (pattern === 'sweep') unit.x += Math.abs(slot) * 95;
            this.units.add(unit);
        }
    }

    moveAll() {
        for (const unit of this.units) {
            unit.previousX = unit.x;
            unit.previousY = unit.y;
            unit.update();
        }
    }

    resolveContacts() {
        let hit: { x: number; y: number } | undefined;
        for (const unit of this.units) {
            if (unit.x + unit.width <= 0) {
                this.units.delete(unit);
                hit = hit || { x: 0, y: unit.y + unit.height / 2 };
                continue;
            }
            const impact = this.world.crewImpact(unit.previousX, unit.previousY, unit.width, unit.height,
                unit.x - unit.previousX, unit.y - unit.previousY);
            if (impact) {
                if (!unit.isBoss) unit.destroy();
                hit = impact;
            }
        }
        return hit;
    }

    snapshot() {
        return Array.from(this.units, unit => unit.snapshot());
    }

    applySnapshot(snapshot: ReturnType<EnemyFleet['snapshot']>, fraction = 1, smooth = false) {
        this.units.clear();
        for (const data of snapshot) {
            const existing = this.remoteUnits.get(data.id);
            const unit = existing?.type === data.type ? existing : this.create(data.type, data.y, data.id);
            const blend = smooth && unit === existing;
            unit.applySnapshot(data, fraction, blend);
            this.units.add(unit);
            if (data.id !== undefined) this.remoteUnits.set(data.id, unit);
        }
        for (const [id, unit] of this.remoteUnits) {
            if (!this.units.has(unit)) this.remoteUnits.delete(id);
        }
    }

    renderAll(fraction = 1) {
        for (const unit of this.units) {
            unit.draw(fraction);
        }
    }
}

export class Enemy {
    private readonly tilt = new ShipTilt();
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
    private readonly spawnScore = this.world.score.count;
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

    constructor(private world: EnemyWorld, readonly type: ShipType, y: number, private readonly id: number) {
        this.ship = ships[type];
        this.width = this.ship.width;
        this.height = this.ship.height;
        this.hull = this.ship.hull;
        this.previousY = y;
        this.spawnY = y;
        this.y = y;
        if (type === 'boss') this.wing = [-1, 1].map(offset => ({ offset, respawnIn: 0 }));
    }

    get isBoss() {
        return this.type in bossSprites;
    }

    follow(leader: Enemy, offset: number) {
        this.leader = leader;
        this.formationOffset = offset;
    }

    joinFormation(pattern: FlightPattern, slot: number, direction: number) {
        this.formation = { pattern, slot, direction };
        this.y = this.formationY();
    }

    snapshot() {
        return {
            id: this.id, type: this.type, x: this.x, y: this.y, age: this.age, attack: this.attack,
            aimAngle: this.aimAngle, hull: this.hull, hitFlash: this.hitFlash, jammed: this.jammed,
            bossImpact: this.bossImpact, shieldHit: this.shieldHit, formation: this.formation,
        };
    }

    applySnapshot(data: ReturnType<Enemy['snapshot']>, fraction: number, blend: boolean) {
        this.previousX = blend ? this.previousX + (this.x - this.previousX) * fraction : data.x;
        this.previousY = blend ? this.previousY + (this.y - this.previousY) * fraction : data.y;
        this.x = data.x;
        this.y = data.y;
        this.age = data.age;
        this.attack = data.attack;
        this.aimAngle = data.aimAngle;
        this.hull = data.hull;
        this.hitFlash = data.hitFlash;
        this.jammed = data.jammed;
        this.bossImpact = data.bossImpact;
        this.shieldHit = data.shieldHit;
        this.formation = data.formation;
    }

    draw(fraction: number) {
        const x = this.previousX + (this.x - this.previousX) * fraction;
        const y = this.previousY + (this.y - this.previousY) * fraction;
        if (x > width + 40) return;
        ctx.save();
        ctx.translate(Math.round(x) - Math.round(this.x), Math.round(y) - Math.round(this.y));
        if (effects.ships) {
            this.tilt.apply(this.x + this.width / 2, this.y + this.height / 2, -1);
            const bob = Math.round(Math.sin(this.age / 13 + this.spawnY / 31) * 2);
            ctx.translate(0, bob);
            this.renderExhaust();
        }
        this.render();
        const damage = 1 - this.hull / this.ship.hull;
        if (damage > 0) {
            // Keep each breach anchored to the same hull plate as the ship moves.
            for (let i = 0; i < Math.ceil(damage * 4); i++) {
                const x = Math.round(this.x + this.width * (0.32 + i * 0.12));
                const y = Math.round(this.y + this.height * (i % 2 ? 0.41 : 0.56));
                ctx.fillStyle = '#351f30';
                ctx.fillRect(x - 2, y - 2, 12, 6);
                glow('#ff652494', '#ff410000', x + 4, y + 1, 26 + damage * 22);
                ctx.fillStyle = '#ff822c';
                ctx.fillRect(x, y, 11, 5);
                if (effects.ships && (this.age + i * 3) % 14 < 8) {
                    ctx.fillStyle = '#ffce7a';
                    ctx.fillRect(x + 2, y, 6, 3);
                }
            }
        }
        if (this.jammed > 0 && this.jammed % 8 < 5) {
            ctx.fillStyle = '#82f6ff';
            ctx.fillRect(this.x + this.width * 0.26, this.y + this.height * 0.25, 12, 4);
            ctx.fillRect(this.x + this.width * 0.61, this.y + this.height * 0.72, 9, 4);
        }
        ctx.restore();
    }

    update() {
        if (this.shieldHit && --this.shieldHit.life === 0) this.shieldHit = undefined;
        if (this.bossImpact && --this.bossImpact.life === 0) this.bossImpact = undefined;
        if (this.jammed > 0 && --this.jammed % 3 !== 0) return;
        this.age++;
        this.hitFlash = Math.max(0, this.hitFlash - 1);
        if (this.isBoss) {
            const station = width - this.width - 38;
            if (this.attack < 0 && this.x > station) {
                this.x = Math.max(station, this.x - this.ship.speed);
                return;
            }
            this.attack = (this.attack + 1) % 190;
            const dash = this.type === 'reaper' && this.attack >= 75 && this.attack <= 146 ?
                Math.sin((this.attack - 75) * Math.PI / 71) : 0;
            this.x = station - width * 0.38 * dash;
            this.y = (height - this.height) * (0.5 + 0.34 * Math.sin(this.age / (this.type === 'bastion' ? 110 : 68)));
            if (this.attack === 38) this.lockAim(this.weakPoint);
            if (this.attack === 68) {
                this.world.enemyFire.volley(this.x, this.weakPoint, this.aimAngle, this.volleySpread);
                this.aimAngle = undefined;
            }
            if (this.type === 'bastion' && [90, 112, 134].includes(this.attack)) {
                this.world.enemyFire.volley(this.x, this.targetY, Math.PI + (this.attack - 112) / 65, bossSpread);
            }
            if (this.type === 'boss') {
                this.maintainWing();
                if (this.hull <= 4 && this.attack === 124) {
                    this.world.enemyFire.volley(this.x, this.weakPoint, Math.PI, [-0.42, -0.14, 0.14, 0.42]);
                }
            }
            return;
        }
        if (this.leader && this.world.enemies.units.has(this.leader)) {
            if (this.leader.isBoss) {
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
            if (pattern === 'braid' && this.age % 96 === (this.formation.slot > 0 ? 66 : 36)) {
                this.lockAim(this.targetY);
                this.world.enemyFire.volley(this.x, this.targetY, this.aimAngle, singleShot);
                this.aimAngle = undefined;
            }
            this.x -= formationProfiles[pattern].speed + surge + Math.min(3, this.spawnScore / 200);
            return;
        }

        const speed = this.ship.speed + Math.min(4, this.spawnScore / 150);

        if (this.type === 'orbiter' && this.age < 340) {
            const orbitX = width * (0.65 + 0.16 * Math.cos(this.age / 39));
            this.x += Math.max(-6, Math.min(6, orbitX - this.x));
            const orbitY = (height - this.height) * (0.5 + 0.32 * Math.sin(this.age / 39));
            this.y += Math.max(-5, Math.min(5, orbitY - this.y));
        } else {
            this.x -= speed;
        }

        if (this.type === 'skimmer') {
            this.y += Math.sin(this.age / 19) * 4;
        } else if (this.type === 'lancer') {
            this.y += this.age % 96 < 48 ? 3 : -3;
        } else if (this.type === 'scout') {
            this.y = this.spawnY + Math.sin(this.age / 12) * 64;
        } else if (this.type === 'interceptor') {
            if (this.age < 65) {
                if (!this.trackedPilot) this.trackedPilot = this.world.nearestPilot(this.x, this.targetY);
                const offset = this.trackedPilot.y + (this.trackedPilot.height - this.height) / 2 - this.y;
                this.y += Math.max(-3, Math.min(3, offset));
            } else if (this.age >= 85) {
                this.x -= 8;
            }
        }

        this.y = Math.max(0, Math.min(height - this.height, this.y));
        if (['arsenal', 'orbiter', 'lancer'].includes(this.type) && this.x < width - this.width) {
            this.attack = (this.attack + 1) % (this.type === 'arsenal' ? 105 : 80);
            if (this.attack === 0) this.lockAim(this.targetY);
            if (this.attack === 36) {
                this.world.enemyFire.volley(this.x, this.targetY, this.aimAngle, this.volleySpread);
                this.aimAngle = undefined;
            }
        }
        if (this.type === 'cruiser' && this.x < width * 0.8 && this.attack < 36) {
            this.attack++;
            if (this.attack === 0) this.lockAim(this.targetY);
            if (this.attack === 36) {
                this.world.enemyFire.volley(this.x, this.targetY, this.aimAngle, singleShot);
                this.aimAngle = undefined;
            }
        }
    }

    private get volleySpread(): readonly number[] {
        if (this.type === 'reaper') return [-0.12, 0.12];
        return this.isBoss || this.type === 'arsenal' ? bossSpread : singleShot;
    }

    private lockAim(y: number) {
        const target = this.world.nearestPilot(this.x, y);
        this.aimAngle = Math.atan2(target.y + target.height / 2 - y, target.x + target.width / 2 - this.x);
    }

    private formationY() {
        const { pattern, slot, direction } = this.formation;
        let offset: number;
        if (pattern === 'braid') {
            offset = direction * slot * Math.cos(this.age / 34) * 95;
        } else if (pattern === 'convoy') {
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
            if (slot.guard && this.world.enemies.units.has(slot.guard)) continue;
            if (slot.respawnIn > 0 && --slot.respawnIn > 0) continue;

            const guard = this.world.enemies.create('escort', this.y);
            guard.leader = this;
            guard.formationOffset = slot.offset;
            guard.reinforcement = Boolean(slot.guard);
            guard.x = slot.guard ? this.x + this.width - 20 : this.x - 75;
            guard.y = guard.bossWingY();
            this.world.enemies.units.add(guard);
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
        const vents = this.isBoss || this.type === 'cruiser' ? [0.34, 0.66] : [0.5];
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
            const boss = this.isBoss;
            const y = boss ? this.weakPoint : this.targetY;
            ctx.save();
            ctx.setLineDash([5, 7]);
            ctx.strokeStyle = '#ffd084';
            ctx.globalAlpha = 0.4 + 0.6 * (boss ? (this.attack - 38) / 30 : this.attack / 36);
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (const offset of this.volleySpread) {
                const angle = this.aimAngle + offset;
                ctx.moveTo(this.x, y);
                ctx.lineTo(this.x + Math.cos(angle) * 140, y + Math.sin(angle) * 140);
            }
            ctx.stroke();
            ctx.restore();
        }
        if (this.isBoss) {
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

    }

    private get exposed() {
        return this.attack >= 68 && this.attack < 152;
    }

    private get weakPoint() {
        return this.y + this.height * (this.hull > this.ship.hull / 2 ? 0.31 : 0.69);
    }

    private renderBoss() {
        const impact = this.bossImpact;
        const age = impact ? bossImpactDuration - impact.life : bossImpactDuration;
        const recoil = effects.ships && age < 10 ? Math.round(Math.sin(age * Math.PI / 10) * 8) : 0;
        const x = this.x + recoil;
        ctx.save();
        if (age < 5) ctx.filter = 'brightness(' + (1.85 - age * 0.15) + ')';
        const stage = Math.min(3, Math.floor(4 * (1 - this.hull / this.ship.hull)));
        const sprite = bossSprites[this.type as keyof typeof bossSprites][stage];
        drawSprite(ctx, sprite, Math.round(x), Math.round(this.y), this.width, this.height);
        ctx.restore();

        this.renderBossShield(x + 19);
        if (impact && effects.explosions) this.renderBossImpact(x + 30, this.y + impact.offsetY, age);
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
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(0.88, 0.95);
        ctx.setLineDash([5, 7]);
        ctx.lineDashOffset = effects.ships ? -this.age * 0.6 : 0;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = charging ? '#ffc4e9' : '#8eeaff';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, start, this.exposed ? gapStart : end);
        if (this.exposed) {
            ctx.moveTo(rx * Math.cos(gapEnd), ry * Math.sin(gapEnd));
            ctx.ellipse(0, 0, rx, ry, 0, gapEnd, end);
        }
        ctx.stroke();
        ctx.restore();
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
        return this.isBoss && this.exposed ? this.weakPoint : this.y + this.height / 2;
    }

    hit(y: number, damage = 1) {
        if (this.isBoss) {
            if (!this.exposed || Math.abs(y - this.weakPoint) > 20) {
                this.shieldHit = { life: 10, offsetY: y - this.y - this.height / 2 };
                return false;
            }
            this.bossImpact = { life: bossImpactDuration, offsetY: y - this.y };
        }
        this.hull = Math.max(0, this.hull - damage);
        this.hitFlash = 5;
        if (this.hull > 0) this.world.explosions.shedArmor(this.x + this.width * 0.22, y, 3);
        if (this.hull === 0) {
            this.destroy();
            if (this.reinforcement) return true;
            this.world.score.up(this.ship.points);
            const tier = this.isBoss ? 'boss' : this.type === 'cruiser' || this.type === 'arsenal' ? 'cruiser' : 'standard';
            this.world.nodes.drop(this.x + this.width / 2, this.y + this.height / 2, tier);
        }
        return true;
    }

    destroy() {
        this.world.enemies.units.delete(this);
        if (this.isBoss) {
            for (const { guard } of this.wing) {
                if (guard && this.world.enemies.units.has(guard)) guard.destroy();
            }
        }
        this.world.sounds.play('explosion');
        this.world.explosions.add(this.x + this.width / 2, this.y + this.height / 2, this.isBoss ? 2.4 : 1);
        this.world.explosions.shedArmor(this.x + this.width / 2, this.y + this.height / 2, this.isBoss ? 10 : 5, this.type);
    }
}
