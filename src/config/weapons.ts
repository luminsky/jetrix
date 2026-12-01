export const weapons = {
    laser: { name: 'Laser', cooldown: 140 },
    plasma: { name: 'Plasma', cooldown: 365 },
    tesla: { name: 'Tesla', cooldown: 490 },
};

export type Weapon = keyof typeof weapons;
