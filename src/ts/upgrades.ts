export const upgradeSpecs = {
    twin: { name: 'Twin laser', icon: 'Ⅱ', price: 2, kind: 'permanent', detail: 'Fire two parallel laser beams.' },
    piercing: { name: 'Piercing laser', icon: '≫', price: 3, kind: 'permanent', detail: 'Each laser beam can hit two enemies.' },
    magnet: { name: 'Node magnet', icon: '∩', price: 3, kind: 'permanent', detail: 'Pull nearby nodes toward your ship.' },
    doublePlasma: { name: 'Dual plasma', icon: 'Ⅱ', price: 3, kind: 'permanent', detail: 'Fire two plasma projectiles.' },
    teslaChain: { name: 'Tesla relay', icon: '✦', price: 3, kind: 'permanent', detail: 'Chain to five targets with longer jumps.' },
    rapidCycle: { name: 'Rapid cycling', icon: '»', price: 3, kind: 'permanent', detail: 'Reduce weapon cooldowns by 18%.' },
    reinforcedHull: { name: 'Reinforced hull', icon: '⬡', price: 4, kind: 'permanent', detail: 'Add one hull point and raise maximum hull to four.' },
    drone: { name: 'Escort drone', icon: '⟡', kind: 'timed', seconds: 20, detail: 'A support drone follows your ship and fires on nearby enemies.' },
    overdrive: { name: 'Overdrive', icon: '↑', kind: 'timed', seconds: 18, detail: 'Reduce weapon cooldowns by 38%.' },
    triplePlasma: { name: 'Triple plasma', icon: 'Ⅲ', kind: 'timed', seconds: 25, detail: 'Fire three plasma projectiles.' },
    plasmaBlast: { name: 'Plasma burst', icon: '✹', kind: 'timed', seconds: 30, detail: 'Plasma impacts splash nearby enemies.' },
    teslaStun: { name: 'Tesla jammer', icon: '⊘', kind: 'timed', seconds: 25, detail: 'Tesla hits briefly slow ships and delay boss attacks.' },
    shield: { name: 'Shield charge', icon: '◇', price: 1, kind: 'charge', detail: 'Absorb the next hit.' },
    repair: { name: 'Hull repair', icon: '+', price: 2, kind: 'repair', detail: 'Restore one hull point.' },
} as const;

export type Upgrade = keyof typeof upgradeSpecs;
export const upgradeIds = Object.keys(upgradeSpecs) as Upgrade[];
type UpgradesOfKind<Kind extends typeof upgradeSpecs[Upgrade]['kind']> = {
    [Id in Upgrade]: typeof upgradeSpecs[Id]['kind'] extends Kind ? Id : never;
}[Upgrade];
export type TimedUpgrade = UpgradesOfKind<'timed'>;
export type ShopUpgrade = Exclude<Upgrade, TimedUpgrade>;
export const shopIds = upgradeIds.filter((id): id is ShopUpgrade => upgradeSpecs[id].kind !== 'timed');
const permanentIds = upgradeIds.filter((id): id is UpgradesOfKind<'permanent'> => upgradeSpecs[id].kind === 'permanent');
export const timedIds = upgradeIds.filter((id): id is TimedUpgrade => upgradeSpecs[id].kind === 'timed');

export class UpgradeOffers {
    private static readonly interval = 30 * 60;
    private ticks = UpgradeOffers.interval;
    offers: readonly ShopUpgrade[] = [];

    reset(upgrades: Upgrades) {
        this.offers = [];
        this.refresh(upgrades);
    }

    update(upgrades: Upgrades) {
        if (--this.ticks <= 0) this.refresh(upgrades);
    }

    get secondsLeft() {
        return Math.ceil(this.ticks / 60);
    }

    private refresh(upgrades: Upgrades) {
        const candidates = permanentIds.filter(id => !upgrades.has(id));
        const available = candidates.filter(id => !this.offers.includes(id));
        const previous = candidates.filter(id => this.offers.includes(id));
        const next: ShopUpgrade[] = [];
        while (next.length < 3 && (available.length || previous.length)) {
            const pool = available.length ? available : previous;
            next.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        this.offers = next;
        this.ticks = UpgradeOffers.interval;
    }
}

export class Upgrades {
    private permanent = new Set<Upgrade>();
    private timers = new Map<Upgrade, number>();
    private shielded = false;

    has(upgrade: Upgrade) {
        if (upgrade === 'shield') return this.shielded;
        return this.permanent.has(upgrade) || this.timers.has(upgrade);
    }

    remaining(upgrade: Upgrade) {
        return Math.ceil((this.timers.get(upgrade) ?? 0) / 60);
    }

    activate(upgrade: Upgrade) {
        const spec = upgradeSpecs[upgrade];
        if (spec.kind === 'permanent') this.permanent.add(upgrade);
        else if (spec.kind === 'timed') this.timers.set(upgrade, spec.seconds * 60);
        else if (spec.kind === 'charge') this.shielded = true;
    }

    absorbHit() {
        const absorbed = this.shielded;
        this.shielded = false;
        return absorbed;
    }

    update() {
        let displayChanged = false;
        for (const [upgrade, ticks] of this.timers) {
            const left = ticks - 1;
            if (left % 60 === 0) displayChanged = true;
            if (left === 0) this.timers.delete(upgrade);
            else this.timers.set(upgrade, left);
        }
        return displayChanged;
    }

    clear() {
        this.permanent.clear();
        this.timers.clear();
        this.shielded = false;
    }
}
