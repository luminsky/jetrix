import type { GameWorld } from '../game/world';
import type { Background } from './background';
import type { Grid, Vignette } from './foreground';
import type { CrtDisplay } from './crt';
import { effects } from '../services/preferences';
import { gameCanvas } from './canvas';

interface SceneLayers {
    bg: Background;
    grid: Grid;
    vignette: Vignette;
    crtDisplay: CrtDisplay;
}

export function renderScene(game: GameWorld, layers: SceneLayers, fraction: number, inMatch: boolean, shield: boolean) {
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
    crtDisplay.render(gameCanvas, effects.crt);
}
