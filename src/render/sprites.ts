import { atlasFrames } from './atlas-frames';

const atlas = new Image();
atlas.src = './assets/img/atlas.png';

export type Sprite = keyof typeof atlasFrames;
export const playerSprites = ['playerA', 'playerB', 'playerC'] as const;
export const bossSprites = {
    boss: ['boss', 'boss1', 'boss2', 'boss3'],
    bastion: ['bastion', 'bastion1', 'bastion2', 'bastion3'],
    reaper: ['reaper', 'reaper1', 'reaper2', 'reaper3'],
} as const;

export function drawSprite(
    context: CanvasRenderingContext2D,
    sprite: Sprite,
    x: number,
    y: number,
    width: number,
    height: number
) {
    if (!atlas.complete || !atlas.naturalWidth) return;
    const [sx, sy, sw, sh] = atlasFrames[sprite];
    context.imageSmoothingEnabled = false;
    context.drawImage(atlas, sx, sy, sw, sh, x, y, width, height);
}
