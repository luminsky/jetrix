interface MovingShip {
    x: number;
    y: number;
    width: number;
    height: number;
    speed: number;
}

export function advancePilot(ship: MovingShip, targetX: number, targetY: number, width: number, height: number) {
    const dx = Math.max(0, Math.min(width - ship.width, targetX)) - ship.x;
    const dy = Math.max(0, Math.min(height - ship.height, targetY)) - ship.y;
    const distance = Math.hypot(dx, dy);
    const fraction = distance > ship.speed ? ship.speed / distance : 1;
    ship.x += dx * fraction;
    ship.y += dy * fraction;
}
