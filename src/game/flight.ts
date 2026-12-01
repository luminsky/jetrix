import type { GameWorld } from './world';
import type { PilotInput } from '../net/coop';
import { Weapon, weapons } from '../config/weapons';
import { UpgradeOffers } from '../systems/upgrades';
import { tick } from './clock';

const baseHull = 3;

interface FlightEvents {
    collected(): void;
    hudChanged(): void;
    noticeExpired(): void;
    waveStarted(wave: number): void;
    finished(): void;
}

export class Flight {
    maxHull = baseHull;
    hull = this.maxHull;
    flightTick = 0;
    private nextShotAt = 0;
    private wingmateNextShot = 0;
    wave = 1;
    private spawned = 0;
    private collisionCooldown = 0;
    noticeTime = 0;
    private nextWaveIn = 90;
    balance = 0;
    readonly upgradeOffers = new UpgradeOffers();

    constructor(private game: GameWorld, private events: FlightEvents) {}

    reset() {
        this.maxHull = this.hull = baseHull;
        this.balance = 0;
        this.flightTick = 0;
        this.nextShotAt = 0;
        this.wingmateNextShot = 0;
        this.collisionCooldown = 0;
        this.wave = 1;
    }

    beginWave() {
        this.spawned = 0;
        this.nextWaveIn = 90;
        this.game.enemies.reset();
        this.noticeTime = 110;
        this.events.waveStarted(this.wave);
        this.events.hudChanged();
    }

    private shotCooldownTicks(gun: Weapon) {
        const cycling = this.game.player.upgrades.has('rapidCycle') ? 0.82 : 1;
        const boost = this.game.player.upgrades.has('overdrive') ? 0.62 : 1;
        return Math.ceil(weapons[gun].cooldown * cycling * boost / tick);
    }

    step(targetX: number, targetY: number, pressed: boolean, held: boolean,
        width: number, height: number, remoteInput: PilotInput | undefined, lastGuestInputTick: number) {
        const { player, wingmate, enemies, nodes, enemyFire, explosions, bullets, upgradePickups, escortDrone, sounds } = this.game;
        this.flightTick++;
        player.update(targetX, targetY);
        if ((pressed || (held && player.gun === 'plasma')) && this.flightTick >= this.nextShotAt) {
            this.nextShotAt = this.flightTick + this.shotCooldownTicks(player.gun);
            player.makeShot();
        }
        if (remoteInput) {
            wingmate.update(remoteInput.x * width, remoteInput.y * height);
            wingmate.gun = remoteInput.gun;
            // Inputs arrive every three ticks. Expire a held trigger if the guest stops sending.
            const heldPlasma = remoteInput.held && wingmate.gun === 'plasma' && this.flightTick - lastGuestInputTick <= 18;
            if ((remoteInput.fire || heldPlasma) && this.flightTick >= this.wingmateNextShot) {
                this.wingmateNextShot = this.flightTick + this.shotCooldownTicks(wingmate.gun);
                wingmate.makeShot();
            }
            remoteInput.fire = false;
        }
        const displayChanged = player.upgrades.update();
        const collected = nodes.update();
        this.upgradeOffers.update(player.upgrades);
        const boost = upgradePickups.update();
        if (boost) player.upgrades.activate(boost);
        if (collected || boost) sounds.play('node');
        if (collected) {
            this.events.collected();
        }
        if (collected > 0 || boost || displayChanged) {
            this.balance += collected;
            this.events.hudChanged();
        }
        if (this.noticeTime > 0 && --this.noticeTime === 0) this.events.noticeExpired();
        this.collisionCooldown = Math.max(0, this.collisionCooldown - 1);
        enemies.moveAll();
        // A weapon hit resolves before ramming or a breach on the same tick.
        bullets.update(true);
        escortDrone.update();
        const contact = enemies.resolveContacts();
        const shot = enemyFire.update();
        if ((contact || shot) && this.collisionCooldown === 0) {
            this.collisionCooldown = 36;
            if (player.upgrades.absorbHit()) sounds.play('shield');
            else this.hull--;
            const impact = shot || contact;
            explosions.add(impact.x, impact.y, this.hull ? 0.55 : 1.5);
            this.events.hudChanged();
            if (this.hull === 0) {
                this.events.finished();
                return;
            }
        }

        const groups = this.wave % 3 === 0 ? 4 : Math.min(5 + this.wave, 12);
        if (this.spawned < groups && enemies.trySpawn(this.wave, this.spawned)) this.spawned++;
        if (this.spawned === groups && enemies.units.size === 0 && !enemyFire.active && --this.nextWaveIn === 0) {
            this.wave++;
            this.beginWave();
        }
    }
}
