import { ctx, gameCanvas, height, width } from '../main';

export class Grid {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private activePattern?: string;
    patterns: Map<string, CanvasPattern> = new Map();

    constructor() {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.resize();
    }

    resize() {
        this.canvas.width = gameCanvas.width;
        this.canvas.height = gameCanvas.height;
        if (this.activePattern) this.set(this.activePattern);
    }

    load(name: string, src: string) {
        return new Promise<CanvasPattern>(resolve => {
            const image = new Image();
            image.src = src;

            image.onload = () => {
                const pattern = ctx.createPattern(image, 'repeat');

                this.patterns.set(name, pattern);

                resolve(pattern);
            };
        });
    }

    set(name: string) {
        this.activePattern = name;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.fillStyle = this.patterns.get(name);
        this.ctx.fillRect(0, 0, width, height);
    }

    render() {
        ctx.drawImage(this.canvas, 0, 0);
    }
}

export class Vignette {
    gradient: CanvasGradient;

    constructor() {
        this.resize();
    }

    resize() {
        this.gradient = ctx.createRadialGradient(
            width / 2,
            height / 2,
            Math.min(width, height) * 0.38,
            width / 2,
            height / 2,
            Math.hypot(width, height) * 0.62
        );
        this.gradient.addColorStop(0, '#0000');
        this.gradient.addColorStop(1, '#000f');
    }
    render() {
        ctx.fillStyle = this.gradient;
        ctx.fillRect(0, 0, width, height);
    }
}
