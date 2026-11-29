const cell = 48;
const atlas = new Image();
atlas.src = './assets/img/jetrix-atlas.png';

// Frames are packed left to right, top to bottom, at the origin of each 48 px cell.
const frames = {
    player: [0, 46, 31],
    fighter: [1, 46, 36],
    scout: [2, 46, 20],
    interceptor: [3, 46, 45],
    cruiser: [4, 46, 29],
    escort: [5, 46, 33],
    boss: [6, 46, 26],
    rockA: [7, 23, 20],
    rockB: [8, 23, 20],
    rockC: [9, 19, 23],
    flameA: [10, 32, 18],
    flameB: [11, 32, 15],
    flameC: [12, 32, 12],
    node: [13, 32, 31],
    plasma: [14, 32, 10],
    blast: [15, 32, 29],
} as const;

export type Sprite = keyof typeof frames;

export function drawSprite(
    context: CanvasRenderingContext2D,
    sprite: Sprite,
    x: number,
    y: number,
    width: number,
    height: number
) {
    if (!atlas.complete || atlas.naturalWidth !== cell * 4) return;
    const [index, sourceWidth, sourceHeight] = frames[sprite];
    const sx = (index % 4) * cell;
    const sy = Math.floor(index / 4) * cell;
    context.drawImage(atlas, sx, sy, sourceWidth, sourceHeight, x, y, width, height);
}
