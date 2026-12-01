import type { Flight } from '../game/flight';
import type { Player } from '../entities/player';
import { shopIds, upgradeSpecs, ShopUpgrade } from '../systems/upgrades';

export function bindWorkshop(flight: Flight, player: Player, signal: AbortSignal,
    canBuy: () => boolean, purchased: () => void, focusClose: () => void) {
    const { upgradeOffers } = flight;
    const shopBalance = document.getElementById('shop-balance');
    const shopRefresh = document.getElementById('shop-refresh');
    const offerColumns = [document.getElementById('upgrade-offers-left'), document.getElementById('upgrade-offers-right')];
    const shipServices = document.getElementById('ship-services');
    let displayedOffers: readonly ShopUpgrade[];
    const upgradeControls = shopIds.map(upgrade => {
        const spec = upgradeSpecs[upgrade];
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.upgrade = upgrade;
        if (spec.kind !== 'permanent') {
            const icon = document.createElement('i');
            icon.className = 'hud-icon service-icon';
            icon.dataset.icon = spec.kind === 'charge' ? 'shield' : 'repair';
            icon.setAttribute('aria-hidden', 'true');
            button.append(icon);
            shipServices.append(button);
        }
        const name = document.createElement('strong');
        name.textContent = spec.name;
        const status = document.createElement('span');
        status.className = 'upgrade-state';
        const lock = document.createElement('span');
        lock.className = 'upgrade-lock';
        lock.setAttribute('role', 'img');
        lock.setAttribute('aria-label', 'Locked');
        lock.title = 'Locked';
        lock.hidden = true;
        const priceLabel = document.createElement('span');
        status.append(priceLabel, lock);
        const detail = document.createElement('span');
        detail.className = 'upgrade-detail';
        detail.textContent = spec.detail;
        button.append(name, status, detail);
        return { upgrade, button, priceLabel, lock };
    });

    function upgradeStatus(upgrade: ShopUpgrade) {
        const spec = upgradeSpecs[upgrade];
        if (spec.kind === 'repair' && flight.hull === flight.maxHull) return 'full';
        if (player.upgrades.has(upgrade)) return spec.kind === 'permanent' ? 'owned' : 'active';
        if (spec.kind === 'permanent' && !upgradeOffers.offers.includes(upgrade)) return 'unavailable';
        return flight.balance < spec.price ? 'unaffordable' : 'available';
    }

    function renderWorkshop() {
        shopBalance.textContent = flight.balance + ' node';
        const offers = upgradeOffers.offers;
        shopRefresh.textContent = offers.length ? 'Refresh in ' + upgradeOffers.secondsLeft + 's of flight' : 'All permanent modules installed';
        document.getElementById('upgrades').hidden = offers.length === 0;
        if (displayedOffers !== offers) {
            for (const column of offerColumns) column.textContent = '';
            offers.forEach((upgrade, index) => {
                const { button } = upgradeControls.find(control => control.upgrade === upgrade);
                button.style.setProperty('--module-order', String(index));
                offerColumns[index % offerColumns.length].append(button);
            });
            displayedOffers = offers;
        }
        for (const { upgrade, button, priceLabel, lock } of upgradeControls) {
            const spec = upgradeSpecs[upgrade];
            const state = upgradeStatus(upgrade);
            button.dataset.status = state;
            button.disabled = state !== 'available';
            lock.hidden = state !== 'unaffordable';
            if (state === 'owned') priceLabel.textContent = 'Owned';
            else if (state === 'active') priceLabel.textContent = 'Charged';
            else if (state === 'full') priceLabel.textContent = 'Hull full';
            else priceLabel.textContent = spec.price + ' node';
        }
    }

    for (const { upgrade, button } of upgradeControls) {
        button.addEventListener('click', () => {
            if (!canBuy() || upgradeStatus(upgrade) !== 'available') return;
            const spec = upgradeSpecs[upgrade];
            flight.balance -= spec.price;
            if (spec.kind === 'repair') flight.hull++;
            else player.upgrades.activate(upgrade);
            if (upgrade === 'reinforcedHull') {
                flight.maxHull++;
                flight.hull++;
            }
            purchased();
            renderWorkshop();
            if (button.disabled) focusClose();
        }, { signal });
    }

    signal.addEventListener('abort', () => {
        for (const { button } of upgradeControls) button.remove();
    }, { once: true });
    return renderWorkshop;
}
