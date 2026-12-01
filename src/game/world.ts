import { Player } from '../entities/player';
import { EnemyFleet } from '../entities/enemy';
import { Nodes } from '../systems/nodes';
import { EnemyFire } from '../systems/enemy-fire';
import { Explosions } from '../render/explosions';
import { Bullets } from '../systems/bullets';
import { UpgradePickups } from '../systems/upgrade-pickups';
import { EscortDrone } from '../entities/escort-drone';
import { Score } from '../systems/score';
import { Sounds } from '../services/sounds';
import { boxEntry } from '../physics/collision';
import { Role } from '../net/coop';

export class GameWorld {
    readonly player: Player;
    readonly wingmate: Player;
    readonly enemies: EnemyFleet = new EnemyFleet(this);
    readonly nodes = new Nodes(this);
    readonly enemyFire = new EnemyFire(this);
    readonly explosions = new Explosions();
    readonly bullets = new Bullets(this);
    readonly upgradePickups = new UpgradePickups(this);
    readonly escortDrone = new EscortDrone(this);

    constructor(initialAim: { x: number; y: number }, readonly score: Score, readonly sounds: Sounds,
        private inMatch: () => boolean, private isHost: () => boolean) {
        this.player = new Player(this, initialAim.x, initialAim.y);
        this.wingmate = new Player(this, initialAim.x, initialAim.y, this.player.upgrades);
    }

    crewShip(id: Role) {
        return id === 'guest' ? this.wingmate : this.player;
    }

    nearestPilot(x: number, y: number) {
        if (!this.inMatch()) return this.player;
        const distance = (ship: Player) =>
            Math.hypot(x - ship.x - ship.width / 2, y - ship.y - ship.height / 2);
        return distance(this.wingmate) < distance(this.player) ? this.wingmate : this.player;
    }

    collideWithCrew(x: number, y: number, w: number, h: number): Role | undefined {
        const overlaps = (ship: Player) =>
            x < ship.x + ship.width && x + w > ship.x && y < ship.y + ship.height && y + h > ship.y;
        if (overlaps(this.player)) return 'host';
        if (this.inMatch() && this.isHost() && overlaps(this.wingmate)) return 'guest';
    }

    crewImpact(x: number, y: number, w: number, h: number, dx: number, dy: number) {
        const entry = (ship: Player) => boxEntry(x, y, dx - (ship.x - ship.previousX), dy - (ship.y - ship.previousY),
            ship.previousX - w, ship.previousY - h, ship.previousX + ship.width, ship.previousY + ship.height);
        const hostTime = entry(this.player);
        const guestTime = this.inMatch() ? entry(this.wingmate) : Infinity;
        const time = Math.min(hostTime, guestTime);
        if (time === Infinity) return;
        const ship = guestTime < hostTime ? this.wingmate : this.player;
        const sx = ship.previousX + (ship.x - ship.previousX) * time;
        const sy = ship.previousY + (ship.y - ship.previousY) * time;
        const ox = x + dx * time;
        const oy = y + dy * time;
        return {
            x: (Math.max(ox, sx) + Math.min(ox + w, sx + ship.width)) / 2,
            y: (Math.max(oy, sy) + Math.min(oy + h, sy + ship.height)) / 2,
        };
    }
}
