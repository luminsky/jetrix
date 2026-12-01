export const gameCanvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
export let width = gameCanvas.width;
export let height = gameCanvas.height;
export const ctx = gameCanvas.getContext('2d');

ctx.imageSmoothingEnabled = false;

const halos = new Map<string, HTMLCanvasElement>();
export function glow(colorFrom: string, colorTo: string, x: number, y: number, size = 50) {
    // Fixed palette halos are reused by pickups, plasma, drones and explosions.
    if (colorFrom.startsWith('#')) {
        const key = colorFrom + colorTo;
        let tile = halos.get(key);
        if (!tile) {
            tile = document.createElement('canvas');
            tile.width = tile.height = 128;
            const brush = tile.getContext('2d');
            const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
            gradient.addColorStop(0, colorFrom);
            gradient.addColorStop(1, colorTo);
            brush.fillStyle = gradient;
            brush.fillRect(0, 0, 128, 128);
            halos.set(key, tile);
        }
        ctx.drawImage(tile, x - size / 2, y - size / 2, size, size);
        return;
    }
    const radial = ctx.createRadialGradient(x, y, 0, x, y, size / 2);
    radial.addColorStop(0, colorFrom);
    radial.addColorStop(1, colorTo);

    ctx.fillStyle = radial;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
}

export function clearHalos() {
    halos.clear();
}

export function resizeCanvas(aspect: number, inMatch: boolean) {
    height = inMatch ? 720 : Math.min(4096, Math.round(Math.max(720, 600 / aspect)));
    width = inMatch ? 1280 : Math.min(4096, Math.max(600, Math.round(height * aspect)));
    if (width !== gameCanvas.width || height !== gameCanvas.height) {
        gameCanvas.width = width;
        gameCanvas.height = height;
        ctx.imageSmoothingEnabled = false;
        return true;
    }
    return false;
}
