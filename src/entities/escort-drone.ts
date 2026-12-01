import { effects } from '../services/preferences';
import { ShipTilt } from '../render/ship-tilt';
import type { GameWorld } from '../game/world';
import { ctx, glow, height, width } from '../render/canvas';
import { Enemy } from './enemy';

export class EscortDrone {
    private readonly tilt = new ShipTilt();
    constructor(private readonly world: Pick<GameWorld, 'player' | 'enemies'>) {}

    private active = false;
    private x = 0;
    private y = 0;
    private offsetX = 0;
    private offsetY = 0;
    private maneuverIn = 0;
    private fireIn = 0;
    private beam?: { x: number; y: number; life: number };

    reset() {
        this.active = false;
        this.maneuverIn = 0;
        this.beam = undefined;
    }

    update() {
        if (!this.world.player.upgrades.has('drone')) {
            if (this.active) this.reset();
            return;
        }
        if (!this.active) {
            this.active = true;
            this.x = Math.max(12, this.world.player.x - 45);
            this.y = this.world.player.y + this.world.player.height / 2;
            this.fireIn = 18;
        }
        if (--this.maneuverIn <= 0) {
            this.offsetX = 33 + Math.random() * 82;
            this.offsetY = (Math.random() < 0.5 ? -1 : 1) * (26 + Math.random() * 70);
            this.maneuverIn = 38 + Math.floor(Math.random() * 48);
        }

        const targetX = Math.max(12, Math.min(width - 12, this.world.player.x - this.offsetX));
        const targetY = Math.max(12, Math.min(height - 12, this.world.player.y + this.world.player.height / 2 + this.offsetY));
        this.x += (targetX - this.x) * 0.095;
        this.y += (targetY - this.y) * 0.075;

        if (this.beam && --this.beam.life === 0) this.beam = undefined;
        if (--this.fireIn > 0) return;

        let target: Enemy | undefined;
        let distance = 430 ** 2;
        for (const enemy of this.world.enemies.units) {
            const dx = enemy.x - this.x;
            const dy = enemy.targetY - this.y;
            const gap = dx * dx + dy * dy;
            if (dx > 0 && gap < distance) {
                distance = gap;
                target = enemy;
            }
        }
        this.fireIn = target ? 46 : 12;
        if (target) {
            const y = target.targetY;
            this.beam = { x: target.x, y, life: 10 };
            target.hit(y);
        }
    }

    snapshot() {
        return { active: this.active, x: this.x, y: this.y, beam: this.beam };
    }

    applySnapshot(snapshot: ReturnType<EscortDrone['snapshot']>) {
        this.active = snapshot.active;
        this.x = snapshot.x;
        this.y = snapshot.y;
        this.beam = snapshot.beam;
    }

    render() {
        if (!this.active) return;
        const x = Math.round(this.x);
        const y = Math.round(this.y);
        ctx.save();
        if (this.beam) {
            ctx.globalAlpha = this.beam.life / 10;
            ctx.beginPath();
            ctx.moveTo(x + 12, y);
            ctx.lineTo(this.beam.x, this.beam.y);
            ctx.strokeStyle = '#ffc462';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.strokeStyle = '#fff2be';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
        if (effects.ships) this.tilt.apply(this.x, this.y, 1);
        glow('#60c9ff55', '#60c9ff00', x, y, 38);
        ctx.fillStyle = '#203953';
        ctx.fillRect(x - 12, y - 7, 16, 14);
        ctx.fillRect(x - 6, y - 11, 8, 22);
        ctx.fillStyle = '#91c9e7';
        ctx.fillRect(x - 8, y - 5, 19, 10);
        ctx.fillStyle = '#32688b';
        ctx.fillRect(x - 2, y - 7, 9, 14);
        ctx.fillStyle = '#e1f8ff';
        ctx.fillRect(x + 6, y - 2, 7, 4);
        ctx.fillStyle = '#63e8fc';
        ctx.fillRect(x - 15, y - 3, 5, 6);
        ctx.restore();
    }
}
