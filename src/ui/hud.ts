import type { Flight } from '../game/flight';
import { Weapon, weapons } from '../config/weapons';
import { Upgrades, upgradeIds, upgradeSpecs } from '../systems/upgrades';

export function createHud() {
    const hullIcons = Array.from(document.querySelectorAll<HTMLElement>('#hull-meter .hud-icon'));
    const waveEl = document.getElementById('wave');
    const shieldEl = document.getElementById('shield');
    const weaponIcon = document.getElementById('weapon-icon');
    const nodeMeter = document.getElementById('node-meter');
    const nodeBalance = document.getElementById('node-balance');
    const activeUpgrades = document.getElementById('active-upgrades');
    const upgradeBadges = upgradeIds.map(upgrade => {
        const badge = document.createElement('span');
        badge.className = 'upgrade-badge';
        badge.dataset.upgrade = upgrade;
        if (upgradeSpecs[upgrade].kind === 'timed') badge.classList.add('timed');
        badge.setAttribute('role', 'img');
        badge.hidden = true;
        activeUpgrades.append(badge);
        return { upgrade, badge };
    });

    function labelMeter(id: string, label: string) {
        const meter = document.getElementById(id);
        meter.title = label;
        meter.setAttribute('aria-label', label);
    }

    function update(flight: Flight, upgrades: Upgrades, gun: Weapon, shielded: boolean, remote?: Record<string, number>) {
        hullIcons.forEach((icon, index) => {
            icon.hidden = index >= flight.maxHull;
            icon.classList.toggle('lost', index >= flight.hull);
        });
        shieldEl.textContent = shielded ? '1' : '0';
        waveEl.textContent = String(flight.wave);
        nodeBalance.textContent = String(flight.balance);
        labelMeter('hull-meter', 'Hull ' + flight.hull + ' of ' + flight.maxHull);
        labelMeter('shield-meter', shielded ? 'Shield charged' : 'Shield offline');
        labelMeter('node-meter', flight.balance + ' node');
        labelMeter('loadout', weapons[gun].name);
        weaponIcon.dataset.icon = gun;

        let hasBadges = false;
        for (const { upgrade, badge } of upgradeBadges) {
            const spec = upgradeSpecs[upgrade];
            const time = remote?.[upgrade];
            const active = spec.kind !== 'charge' && (remote ? time !== undefined : upgrades.has(upgrade));
            badge.hidden = !active;
            if (!active) continue;
            hasBadges = true;
            const remaining = time ?? upgrades.remaining(upgrade);
            badge.textContent = spec.icon + (remaining ? ' ' + remaining + 's' : '');
            badge.title = spec.name + (remaining ? ' · ' + remaining + 's' : '');
            badge.setAttribute('aria-label', badge.title);
        }
        activeUpgrades.hidden = !hasBadges;
    }

    let nodePulse: Animation | undefined;
    function pulse() {
        nodePulse?.cancel();
        nodePulse = nodeMeter.animate([
            { transform: 'scale(1)', color: '#ddd5f1' },
            { transform: 'scale(1.24)', color: '#a8efff', offset: 0.27 },
            { transform: 'scale(1)', color: '#ddd5f1' },
        ], { duration: 330, easing: 'ease-out' });
    }

    function dispose() {
        nodePulse?.cancel();
        for (const { badge } of upgradeBadges) badge.remove();
    }

    return { update, pulse, dispose };
}
