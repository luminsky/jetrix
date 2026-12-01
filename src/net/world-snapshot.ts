import type { WorldSnapshot } from './capture-world';
import { ships as enemySpecs, isShipType, isFlightPattern } from '../config/enemies';
import { timedIds, upgradeIds } from '../systems/upgrades';

type RecordValue = Record<string, unknown>;
type Check = (value: unknown) => boolean;

function record(value: unknown): value is RecordValue {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function between(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function count(value: unknown, minimum = 0) {
    return between(value, minimum, Number.MAX_SAFE_INTEGER) && Number.isInteger(value);
}

function list(value: unknown, check: Check, limit = 512) {
    return Array.isArray(value) && value.length <= limit && value.every(check);
}

function optional(value: unknown, check: Check) {
    return value === undefined || check(value);
}

function point(value: unknown): value is RecordValue {
    return record(value) && coordinate(value.x) && coordinate(value.y);
}

function coordinate(value: unknown) {
    return between(value, -1000000, 1000000);
}

function moving(value: unknown): value is RecordValue {
    return point(value) && coordinate(value.vx) && coordinate(value.vy);
}

function impact(value: unknown, duration: number) {
    return record(value) && between(value.life, 1, duration) && coordinate(value.offsetY);
}

function enemy(value: unknown) {
    return point(value) && optional(value.id, id => count(id, 1)) && isShipType(value.type) && count(value.age) && between(value.attack, -1, 189) &&
        between(value.hull, 1, enemySpecs[value.type].hull) && between(value.hitFlash, 0, 5) && between(value.jammed, 0, 42) &&
        optional(value.aimAngle, angle => between(angle, -Math.PI, Math.PI)) &&
        optional(value.bossImpact, hit => impact(hit, 18)) && optional(value.shieldHit, hit => impact(hit, 10)) &&
        optional(value.formation, f => record(f) && isFlightPattern(f.pattern) &&
            [-1, 0, 1].some(slot => slot === f.slot) && (f.direction === -1 || f.direction === 1));
}

function bullets(value: unknown) {
    return record(value) &&
        list(value.beams, b => point(b) && coordinate(b.start) && coordinate(b.end) && between(b.age, 0, 0.5)) &&
        list(value.plasma, p => moving(p) && coordinate(p.angle) && typeof p.explosive === 'boolean') &&
        list(value.bursts, b => point(b) && between(b.life, 1, 16)) &&
        list(value.arcs, a => record(a) && between(a.life, 1, 11) &&
            Array.isArray(a.path) && a.path.length > 0 && list(a.path, point, 16));
}

function nodes(value: unknown) {
    return record(value) &&
        list(value.pickups, p => moving(p) && between(p.age, 0, 540) && coordinate(p.phase)) &&
        list(value.arrivals, a => point(a) && between(a.age, 0, 23) && coordinate(a.phase) &&
            (a.pilot === undefined || a.pilot === 'host' || a.pilot === 'guest'));
}

function explosions(value: unknown) {
    return record(value) && between(value.flash, 0, 1) &&
        list(value.bursts, b => point(b) && between(b.size, 0, 10) && between(b.life, 1, 14)) &&
        optional(value.debris, parts => list(parts, p => moving(p) && between(p.duration, 60, 180) &&
            between(p.life, 0, p.duration) && between(p.size, 8, 16) &&
            (p.ship === undefined || (isShipType(p.ship) && count(p.section) && between(p.section, 0, 2))), 96)) &&
        list(value.sparks, s => moving(s) && between(s.duration, 1, 46) &&
            between(s.life, 0, s.duration) && between(s.size, 1, 20));
}

export const sharedSounds = ['laser', 'plasma', 'tesla', 'explosion', 'node', 'shield'];

export function validWorld(value: unknown): value is WorldSnapshot {
    if (!record(value)) return false;
    const { ships, upgrades, enemyFire, pickups, drone } = value;
    if (value.tick !== undefined) {
        if (!count(value.tick) || !Array.isArray(value.enemies) || value.enemies.length > 512) return false;
        const ids = new Set<number>();
        for (const unit of value.enemies) {
            if (!record(unit) || typeof unit.id !== 'number' || ids.has(unit.id)) return false;
            ids.add(unit.id);
        }
    }
    if (value.models !== undefined && !(Array.isArray(value.models) && value.models.length === 2 &&
        value.models[0] !== value.models[1] && value.models.every(model => count(model) && between(model, 0, 2)))) return false;
    return Array.isArray(ships) && ships.length === 2 &&
        ships.every(ship => Array.isArray(ship) && ship.length === 2 && ship.every(coordinate)) &&
        count(value.maxHull, 1) && between(value.maxHull, 1, 4) && count(value.hull) &&
        between(value.hull, 0, value.maxHull) && count(value.wave, 1) && count(value.balance) &&
        count(value.score) && typeof value.shield === 'boolean' && record(upgrades) &&
        Object.entries(upgrades).every(([id, time]) => upgradeIds.some(key => key === id) && count(time)) &&
        list(value.enemies, enemy) && bullets(value.bullets) && nodes(value.nodes) &&
        record(enemyFire) && list(enemyFire.bolts, moving) && explosions(value.explosions) &&
        record(pickups) && optional(pickups.pickup, p => point(p) && count(p.age) && timedIds.some(id => id === p.upgrade)) &&
        point(drone) && typeof drone.active === 'boolean' && optional(drone.beam, b => point(b) && between(b.life, 1, 10)) &&
        list(value.sounds, sound => sharedSounds.some(name => name === sound), 16);
}
