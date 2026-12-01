// The interval of overlap is clipped to one simulation tick.
export function boxEntry(x: number, y: number, dx: number, dy: number,
    left: number, top: number, right: number, bottom: number) {
    let entry = -Infinity;
    let exit = Infinity;
    if (dx === 0) {
        if (x <= left || x >= right) return Infinity;
    } else {
        const a = (left - x) / dx;
        const b = (right - x) / dx;
        entry = Math.min(a, b);
        exit = Math.max(a, b);
    }
    if (dy === 0) {
        if (y <= top || y >= bottom) return Infinity;
    } else {
        const a = (top - y) / dy;
        const b = (bottom - y) / dy;
        entry = Math.max(entry, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
    }
    return exit > 0 && entry < exit && entry <= 1 ? Math.max(0, entry) : Infinity;
}
