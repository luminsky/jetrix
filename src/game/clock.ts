export const tick = 1000 / 60;

export class FixedClock {
    private previous = 0;
    private lag = 0;

    reset(now: number) {
        this.previous = now;
        this.lag = 0;
    }

    advance(now: number, running: boolean, step: () => void) {
        const elapsed = now - this.previous;
        this.previous = now;
        if (!running) return false;
        this.lag += Math.max(0, Math.min(elapsed, 5 * tick));
        const needsRender = this.lag >= tick;
        while (this.lag >= tick) {
            step();
            this.lag -= tick;
        }
        return needsRender;
    }
}
