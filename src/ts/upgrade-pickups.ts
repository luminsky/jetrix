import { ctx, collideWithCrew, glow, height, width } from '../main';
import { timedIds, TimedUpgrade, upgradeSpecs } from './upgrades';

interface Pickup {
    upgrade: TimedUpgrade;
    x: number;
    y: number;
    age: number;
}

export class UpgradePickups {
    private pickup?: Pickup;
    private spawnIn = 0;

    reset() {
        this.pickup = undefined;
        this.spawnIn = 450 + Math.floor(Math.random() * 360);
    }

    resize(scaleX: number, scaleY: number) {
        if (!this.pickup) return;
        this.pickup.x *= scaleX;
        this.pickup.y *= scaleY;
    }

    update() {
        if (!this.pickup) {
            if (--this.spawnIn > 0) return;
            const upgrade = timedIds[Math.floor(Math.random() * timedIds.length)];
            this.pickup = { upgrade, x: width + 22, y: height * (0.16 + Math.random() * 0.68), age: 0 };
        }

        const pickup = this.pickup;
        pickup.x -= 3;
        pickup.age++;
        const y = this.displayY(pickup);
        const collected = collideWithCrew(pickup.x - 14, y - 14, 28, 28);
        if (collected || pickup.x < -45) {
            this.pickup = undefined;
            this.spawnIn = 540 + Math.floor(Math.random() * 540);
        }
        if (collected) return pickup.upgrade;
    }

    private displayY(pickup: Pickup) {
        return pickup.y + Math.sin(pickup.age / 16) * 7;
    }

    snapshot() {
        return { pickup: this.pickup };
    }

    applySnapshot(snapshot: ReturnType<UpgradePickups['snapshot']>) {
        this.pickup = snapshot.pickup;
    }

    render() {
        if (!this.pickup) return;
        const { x, upgrade, age } = this.pickup;
        const y = this.displayY(this.pickup);
        const spec = upgradeSpecs[upgrade];
        ctx.save();
        glow('#f4a4ff8d', '#ca4ef700', x, y, 69);
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#381b63';
        ctx.strokeStyle = '#ffc2ff';
        ctx.lineWidth = 2;
        ctx.fillRect(-11, -11, 22, 22);
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.rotate(-Math.PI / 4);
        ctx.fillStyle = '#fbe8ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 17px Jura, sans-serif';
        ctx.fillText(spec.icon, 0, 0);
        ctx.font = '700 13px Jura, sans-serif';
        ctx.fillText(spec.name, 0, -26);
        for (let i = 0; i < 3; i++) {
            const angle = age / 19 + i * Math.PI * 2 / 3;
            ctx.fillRect(Math.round(Math.cos(angle) * 22), Math.round(Math.sin(angle) * 22), 2, 2);
        }
        ctx.restore();
    }
}
