import { ctx } from './canvas';

export class ShipTilt {
    private angle = 0;
    private lastFrame = 0;
    private lastY = 0;

    apply(centerX: number, centerY: number, direction: number) {
        const now = performance.now();
        const elapsed = now - this.lastFrame;
        if (elapsed > 200 || !this.lastFrame) {
            this.angle = 0;
        } else if (elapsed > 0) {
            const speed = (centerY - this.lastY) / elapsed;
            const target = direction * 0.23 * Math.tanh(speed * 3);
            this.angle += (target - this.angle) * (1 - Math.exp(-elapsed / 95));
        }
        this.lastFrame = now;
        this.lastY = centerY;
        ctx.translate(centerX, centerY);
        ctx.rotate(this.angle);
        ctx.translate(-centerX, -centerY);
    }
}
