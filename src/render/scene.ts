import type { GameWorld } from '../game/world';
import type { Background } from './background';
import type { Grid, Vignette } from './foreground';
import type { CrtDisplay } from './crt';
import { effects } from '../services/preferences';
import { ctx, gameCanvas } from './canvas';

interface SceneLayers {
    bg: Background;
    grid: Grid;
    vignette: Vignette;
    crtDisplay: CrtDisplay;
}

export function renderScene(game: GameWorld, layers: SceneLayers, fraction: number, inMatch: boolean, shield: boolean,
    cursor?: { x: number; y: number }) {
    const { bg, grid, vignette, crtDisplay } = layers;
    const { player, wingmate, enemies, escortDrone, nodes, upgradePickups, bullets, enemyFire, explosions } = game;
    bg.render();
    explosions.renderFlash();
    enemies.renderAll(fraction);
    escortDrone.render();
    player.render(false, shield, fraction);
    if (inMatch) wingmate.render(true, shield, fraction);
    nodes.render();
    upgradePickups.render();
    bullets.render();
    enemyFire.render();
    explosions.render();
    if (effects.grid) grid.render();
    vignette.render();
    if (cursor) {
        ctx.save();
        ctx.strokeStyle = '#ccffff';
        ctx.lineWidth = 1.5;
        ctx.shadowColor = '#073542';
        ctx.shadowBlur = 3;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
            const angle = i * Math.PI / 2;
            ctx.moveTo(cursor.x + 8 * Math.cos(angle), cursor.y + 8 * Math.sin(angle));
            ctx.arc(cursor.x, cursor.y, 8, angle, angle + Math.PI / 4);
        }
        ctx.stroke();
        ctx.restore();
    }
    crtDisplay.render(gameCanvas, effects.crt);
}
