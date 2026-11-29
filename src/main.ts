import './style.scss';
import { Explosions } from './ts/explosions';
import { Grid, Vignette } from './ts/foreground';
import { Background } from './ts/background';
import { CrtDisplay } from './ts/crt';
import { effectIds, effects, readPreference, setEffect, visualEffects, writePreference } from './ts/preferences';
import { Bullets } from './ts/bullets';
import { EnemyFire } from './ts/enemy-fire';
import { EscortDrone } from './ts/escort-drone';
import { Enemy } from './ts/enemy';
import { CoopClient, PilotInput, Role, RoomEvent } from './ts/coop';
import { Leaderboard } from './ts/leaderboard';
import { Nodes } from './ts/nodes';
import { Player, Weapon, weapons } from './ts/player';
import { Sounds } from './ts/sounds';
import { Score } from './ts/score';
import { ShopUpgrade, UpgradeOffers, shopIds, upgradeIds, upgradeSpecs } from './ts/upgrades';
import { UpgradePickups } from './ts/upgrade-pickups';

export const gameCanvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
const gameContainer = document.getElementById('game-container');
export const scoreEl = document.getElementById('score');
export let width = gameCanvas.width;
export let height = gameCanvas.height;
export const ctx = gameCanvas.getContext('2d');

ctx.imageSmoothingEnabled = false;

export let mouseX = 300;
export let mouseY = fit(height / 2);

export function fit(n: number) {
    return Math.trunc(n / 10) * 10;
}

export function glow(colorFrom: string, colorTo: string, x: number, y: number, size = 50) {
    const radial = ctx.createRadialGradient(x, y, 0, x, y, size / 2);
    radial.addColorStop(0, colorFrom);
    radial.addColorStop(1, colorTo);

    ctx.fillStyle = radial;
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
}

export const sounds = new Sounds();
export const score = new Score();
export const player = new Player();
const wingmate = new Player(player.upgrades);
export const nodes = new Nodes();
export const enemyFire = new EnemyFire();
export const explosions = new Explosions();
export const bullets = new Bullets();

const bg = new Background();
const grid = new Grid();
const vignette = new Vignette();
const crtDisplay = new CrtDisplay(document.querySelector<HTMLCanvasElement>('#crt-display'), render);
const leaderboard = new Leaderboard();
const displayStatus = document.getElementById('display-status');
const fullscreenButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-fullscreen]'));
let fullscreenPending = false;

const panel = document.getElementById('panel');
const flightMenu = document.getElementById('flight-menu');
const panelShell = document.getElementById('panel-shell');
const panelContent = document.getElementById('panel-content');
const reducedMenuMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const menuExits = new WeakMap<HTMLElement, Animation>();
let panelTransition: Animation | undefined;
let panelResize: Animation | undefined;

function panelSize() {
    const style = getComputedStyle(panel);
    return { width: style.width, height: style.height };
}

function animatePanelResize(previousSize: ReturnType<typeof panelSize>) {
    const nextSize = panelSize();
    if (previousSize.width === nextSize.width && previousSize.height === nextSize.height) return;
    panelResize = panel.animate([previousSize, nextSize], {
        duration: 240,
        easing: 'cubic-bezier(0.2, 0.7, 0.25, 1)',
    });
}

function hideMenu(menu: HTMLElement) {
    if (menu.hidden || menuExits.has(menu)) return;
    if (reducedMenuMotion.matches) {
        menu.hidden = true;
        return;
    }
    menu.inert = true;
    const exit = menu.animate([
        { opacity: getComputedStyle(menu).opacity },
        { opacity: 0 },
    ], { duration: 150, easing: 'ease-in', fill: 'forwards' });
    menuExits.set(menu, exit);
    exit.onfinish = () => {
        menu.hidden = true;
        menu.inert = false;
        menuExits.delete(menu);
        exit.cancel();
    };
}

function showMenu(menu: HTMLElement) {
    const exit = menuExits.get(menu);
    if (exit) {
        exit.cancel();
        menuExits.delete(menu);
    }
    menu.inert = false;
    menu.hidden = false;
}

function centerPanel() {
    panel.style.removeProperty('--menu-x');
    panel.style.removeProperty('--menu-y');
}

gameContainer.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || panelShell.hidden || panelShell.inert || reducedMenuMotion.matches) return;
    const rect = panelShell.getBoundingClientRect();
    panel.style.setProperty('--menu-x', ((event.clientX - rect.left) / rect.width - 0.5) * 14 + 'px');
    panel.style.setProperty('--menu-y', ((event.clientY - rect.top) / rect.height - 0.5) * 10 + 'px');
});
gameContainer.addEventListener('pointerleave', centerPanel);
const startView = document.getElementById('start-view');
const pauseView = document.getElementById('pause-view');
const awayPause = document.getElementById('away-pause');
const closeButton = document.getElementById('close-panel');
const weaponControls = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-gun]'));
const title = document.getElementById('panel-title');
const form = document.querySelector<HTMLFormElement>('#start-form');
const nameInput = document.querySelector<HTMLInputElement>('#pilot-name');
const startButton = document.querySelector<HTMLButtonElement>('#start-button');
const pauseButton = document.querySelector<HTMLButtonElement>('#pause-button');
const records = document.getElementById('records');
const summary = document.getElementById('run-summary');
const hullIcons = Array.from(document.querySelectorAll<HTMLElement>('#hull-meter .hud-icon'));
const waveEl = document.getElementById('wave');
const shieldEl = document.getElementById('shield');
const weaponIcon = document.getElementById('weapon-icon');
const nodeMeter = document.getElementById('node-meter');
const coopLobby = document.getElementById('coop-lobby');
const coopChoice = document.getElementById('coop-choice');
const coopDetails = document.getElementById('coop-details');
const coopResult = document.getElementById('coop-result');
const rematchRoom = document.querySelector<HTMLButtonElement>('#rematch-room');
const rematchStatus = document.getElementById('rematch-status');
const coopEntry = document.querySelector<HTMLButtonElement>('[data-panel=coop]');
const coopName = document.querySelector<HTMLInputElement>('#coop-name');
const roomCode = document.querySelector<HTMLInputElement>('#room-code');
const roomStatus = document.getElementById('room-status');
const createRoom = document.querySelector<HTMLButtonElement>('#create-room');
const joinRoom = document.querySelector<HTMLFormElement>('#join-room');
const launchRoom = document.querySelector<HTMLButtonElement>('#launch-room');
const coopFlightStatus = document.getElementById('coop-flight-status');
const networkStatus = document.getElementById('network-status');
const leaveCoop = document.getElementById('leave-coop');
const rankingStatus = document.getElementById('ranking-status');
const rankingButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-ranking]'));
let ranking: 'local' | 'solo' | 'coop' = 'local';
let rankingRequest = 0;
let online = false;
let coopEnabled = false;
let peerConnected = false;
let reconnecting = false;
let joiningRoom = false;
let pendingFinish: { type: 'finish'; score: number; wave: number } | undefined;
let role: Role | undefined;
let inMatch = false;
let hostPaused = false;
let networkTick = 0;
let runSerial = 0;
const sharedSounds = ['laser', 'plasma', 'tesla', 'explosion', 'node', 'shield'];
const queuedSounds: string[] = [];
sounds.onPlay = name => {
    if (inMatch && role === 'host' && sharedSounds.includes(name) && queuedSounds.length < 16) queuedSounds.push(name);
};
let remoteShield = false;
let remoteUpgrades: Record<string, number> = {};
let guestGun: Weapon = 'laser';
let wingmateNextShot = 0;
let remoteInput: PilotInput = { x: 0.2, y: 0.65, gun: 'laser', fire: false };
const coop = new CoopClient<ReturnType<typeof captureWorld>>(onRoomEvent);
const workshop = document.getElementById('workshop');
const settings = document.getElementById('settings');
const effectOptions = document.getElementById('effect-options');
const muteAudio = document.querySelector<HTMLInputElement>('#mute-audio');
const audioVolume = document.querySelector<HTMLInputElement>('#audio-volume');
muteAudio.checked = readPreference('audio.muted') === 'on';
const savedVolume = readPreference('audio.volume');
if (savedVolume && Number.isFinite(Number(savedVolume))) audioVolume.value = savedVolume;

function syncAudio() {
    sounds.configure(muteAudio.checked, audioVolume.valueAsNumber / 100);
    audioVolume.setAttribute('aria-valuetext', audioVolume.value + '%');
}

syncAudio();
muteAudio.addEventListener('change', () => {
    syncAudio();
    writePreference('audio.muted', muteAudio.checked ? 'on' : 'off');
});
audioVolume.addEventListener('input', () => {
    syncAudio();
    writePreference('audio.volume', audioVolume.value);
});
const crt = document.getElementById('crt');
const nodeBalance = document.getElementById('node-balance');
const shopBalance = document.getElementById('shop-balance');
const activeUpgrades = document.getElementById('active-upgrades');
const shopRefresh = document.getElementById('shop-refresh');
const offerColumns = [document.getElementById('upgrade-offers-left'), document.getElementById('upgrade-offers-right')];
const shipServices = document.getElementById('ship-services');
const upgradeOffers = new UpgradeOffers();
const upgradePickups = new UpgradePickups();
const escortDrone = new EscortDrone();
let displayedOffers: readonly ShopUpgrade[];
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
const weaponOrder: Weapon[] = ['laser', 'plasma', 'tesla'];

const waveNotice = document.getElementById('wave-notice');

const baseHull = 3;
let maxHull = baseHull;
const tick = 1000 / 60;
type PanelView = 'start' | 'pause' | 'upgrade' | 'settings' | 'leaderboard' | 'coop' | 'coop-create' | 'coop-join';
const panelTitles: Record<Exclude<PanelView, 'start'>, string> = {
    pause: 'Paused', upgrade: 'Upgrade', settings: 'Settings', leaderboard: 'Leaderboard', coop: 'Co-op',
    'coop-create': 'Create room', 'coop-join': 'Join room',
};
let panelView: PanelView = 'start';
let state: 'ready' | 'playing' | 'quick' | 'paused' | 'away' | 'finished' = 'ready';
let pilot = '';
let hull = maxHull;
let lastFrame = 0;
let lag = 0;
let nextShotAt = 0;
let spaceHeld = false;
let firingPointer: number | undefined;
let wave = 1;
let spawned = 0;
let collisionCooldown = 0;
let noticeTime = 0;
let nextWaveIn = 90;
let balance = 0;
let nodePulse: Animation | undefined;

export function collideWithCrew(x: number, y: number, w: number, h: number) {
    const overlaps = (ship: Player) =>
        x < ship.x + ship.width && x + w > ship.x && y < ship.y + ship.height && y + h > ship.y;
    return overlaps(player) || (inMatch && role === 'host' && overlaps(wingmate));
}

function captureWorld() {
    return {
        ships: [[player.x, player.y], [wingmate.x, wingmate.y]],
        hull, maxHull, wave, balance, score: score.count, shield: player.upgrades.has('shield'),
        upgrades: upgradeIds.reduce<Record<string, number>>((active, id) => {
            if (player.upgrades.has(id)) active[id] = player.upgrades.remaining(id);
            return active;
        }, {}),
        enemies: Enemy.snapshot(), bullets: bullets.snapshot(), nodes: nodes.snapshot(),
        enemyFire: enemyFire.snapshot(), explosions: explosions.snapshot(),
        pickups: upgradePickups.snapshot(), drone: escortDrone.snapshot(), sounds: queuedSounds.splice(0),
    };
}

function applyWorld(world: ReturnType<typeof captureWorld>) {
    const arrays: unknown[] = [world?.ships, world?.enemies, world?.bullets?.beams, world?.bullets?.plasma,
        world?.bullets?.bursts, world?.bullets?.arcs, world?.nodes?.pickups, world?.nodes?.arrivals,
        world?.enemyFire?.bolts, world?.explosions?.sparks, world?.explosions?.bursts];
    if (!arrays.every(list => Array.isArray(list) && list.length <= 512 &&
        list.every(item => item && typeof item === 'object')) ||
        world.bullets.arcs.some(arc => !Array.isArray(arc.path) || !arc.path.length ||
            arc.path.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) ||
        world.ships.length !== 2 ||
        !world.ships.every(ship => Array.isArray(ship) && ship.length === 2 && ship.every(Number.isFinite)) ||
        ![world.hull, world.maxHull, world.wave, world.balance, world.score].every(Number.isSafeInteger) ||
        !world.upgrades || !world.pickups || !world.drone) return;

    [player.x, player.y] = world.ships[0];
    [wingmate.x, wingmate.y] = world.ships[1];
    const hudChanged = hull !== world.hull || maxHull !== world.maxHull || wave !== world.wave ||
        balance !== world.balance || remoteShield !== world.shield ||
        upgradeIds.some(id => remoteUpgrades[id] !== world.upgrades[id]);
    hull = world.hull;
    maxHull = world.maxHull;
    wave = world.wave;
    balance = world.balance;
    remoteShield = world.shield;
    remoteUpgrades = world.upgrades;
    score.set(world.score);
    Enemy.applySnapshot(world.enemies);
    bullets.applySnapshot(world.bullets);
    nodes.applySnapshot(world.nodes);
    enemyFire.applySnapshot(world.enemyFire);
    explosions.applySnapshot(world.explosions);
    upgradePickups.applySnapshot(world.pickups);
    escortDrone.applySnapshot(world.drone);
    if (hudChanged) updateHud();
    if (Array.isArray(world.sounds)) {
        for (const name of world.sounds.slice(0, 16)) if (sharedSounds.includes(name)) sounds.play(name);
    }
}

function sendPilotInput(fire = false) {
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    coop.send({ type: 'input', x: clamp(mouseX / width), y: clamp(mouseY / height), gun: guestGun, fire });
}

function sendHostPause(paused: boolean) {
    if (!inMatch || role !== 'host') return;
    remoteInput.fire = false;
    coop.send({ type: 'pause', paused });
}

function setNetworkStatus(message: string) {
    networkStatus.textContent = message;
    networkStatus.hidden = !message;
}

function isLobby(view: PanelView) {
    return view === 'coop' || view === 'coop-create' || view === 'coop-join';
}

function refreshCoopUi() {
    const teamResult = Boolean(role && state === 'finished');
    const formLocked = Boolean(role || joiningRoom || reconnecting);
    createRoom.disabled = formLocked;
    joinRoom.querySelector('button').disabled = formLocked;
    coopName.disabled = formLocked;
    form.hidden = Boolean(role) || reconnecting;
    coopEntry.hidden = !coopEnabled || Boolean(role) || reconnecting;
    coopResult.hidden = !teamResult;
    rematchRoom.hidden = role !== 'host';
    rematchRoom.disabled = !peerConnected || reconnecting || Boolean(pendingFinish);
    rematchStatus.textContent = pendingFinish ? 'Saving team result…' :
        !peerConnected || reconnecting ? 'Waiting for the other pilot to reconnect…' :
        role === 'guest' ? 'Waiting for the host to start a rematch…' : '';
    launchRoom.hidden = role !== 'host' || !peerConnected;
    launchRoom.disabled = !peerConnected || reconnecting;
}

function refreshFlightStatus() {
    coopFlightStatus.hidden = !inMatch || state === 'finished';
    coopFlightStatus.textContent = reconnecting ? 'Reconnecting…' :
        !peerConnected ? 'Waiting for the other pilot to reconnect…' : hostPaused ? 'Host paused' : pilot;
}

function clearRoom(notify = false) {
    if (notify) coop.send({ type: 'leave' });
    coop.close();
    role = undefined;
    inMatch = false;
    hostPaused = false;
    peerConnected = false;
    reconnecting = false;
    joiningRoom = false;
    pendingFinish = undefined;
    coopFlightStatus.hidden = true;
    queuedSounds.length = 0;
    roomStatus.textContent = '';
    refreshCoopUi();
}

function startRoomRun(names: string[]) {
    inMatch = true;
    hostPaused = false;
    pendingFinish = undefined;
    resize();
    startRun(names.join(' + '));
    refreshFlightStatus();
}

function showTeamResult(result: { score: number; wave: number; saved: boolean }) {
    if (role === 'guest' && state !== 'finished') sounds.play('death');
    score.set(result.score);
    wave = result.wave;
    hull = 0;
    pendingFinish = undefined;
    inMatch = false;
    hostPaused = false;
    refreshFlightStatus();
    updateHud();
    setNetworkStatus(result.saved ? 'Team result saved to Global co-op.' : 'Global ranking unavailable.');
    showPanel('finished');
}

function onRoomEvent(event: RoomEvent<ReturnType<typeof captureWorld>>) {
    switch (event.type) {
        case 'room':
            role = event.role ?? role;
            joiningRoom = false;
            peerConnected = event.connected;
            roomStatus.textContent = event.names.length === 1
                ? 'Room ' + event.code + ' · Waiting for a second pilot'
                : 'Room ' + event.code + ' · ' + event.names.join(' + ');
            refreshCoopUi();
            refreshFlightStatus();
            break;
        case 'start':
            startRoomRun(event.names);
            break;
        case 'peer':
            peerConnected = event.connected;
            if (!peerConnected) remoteInput.fire = false;
            refreshCoopUi();
            refreshFlightStatus();
            break;
        case 'reconnecting':
            reconnecting = true;
            peerConnected = false;
            remoteInput.fire = false;
            if (!role) setPanelView('coop-join');
            roomStatus.textContent = 'Reconnecting to your room…';
            refreshCoopUi();
            refreshFlightStatus();
            break;
        case 'resumed':
            reconnecting = false;
            hostPaused = event.paused;
            if (event.active && !inMatch && role === 'guest') {
                startRoomRun(event.names);
                hostPaused = event.paused;
            }
            if (event.world && role === 'guest' && inMatch) applyWorld(event.world);
            if (event.result) {
                pilot = event.names.join(' + ');
                showTeamResult(event.result);
            } else if (pendingFinish && event.active) {
                coop.send(pendingFinish);
            } else if (inMatch && role === 'host' && !event.finishing) {
                sendHostPause(state !== 'playing');
            }
            refreshCoopUi();
            refreshFlightStatus();
            break;
        case 'input':
            remoteInput = { ...event, fire: event.fire || remoteInput.fire };
            break;
        case 'snapshot':
            if (inMatch && role === 'guest') applyWorld(event.world);
            break;
        case 'pause':
            hostPaused = event.paused;
            refreshFlightStatus();
            break;
        case 'finish':
            showTeamResult(event);
            break;
        case 'error':
            if (!role) clearRoom();
            roomStatus.textContent = event.message;
            break;
        case 'closed': {
            const wasInRoom = Boolean(role);
            clearRoom();
            if (wasInRoom) {
                state = 'ready';
                finishDisconnect(event.message);
            } else {
                roomStatus.textContent = event.message;
            }
            break;
        }
    }
}

function finishDisconnect(message: string) {
    hideMenu(flightMenu);
    awayPause.hidden = true;
    pauseButton.hidden = true;
    waveNotice.hidden = true;
    gameCanvas.classList.remove('playing');
    summary.hidden = true;
    startButton.textContent = 'Start run';
    setNetworkStatus(message);
    setPanelView('start');
    resize();
}

function enterRoom(action: 'create' | 'join') {
    const name = coopName.value.trim();
    if (!name) {
        coopName.setCustomValidity('Enter a pilot name.');
        coopName.reportValidity();
        return;
    }
    const code = roomCode.value.trim().toUpperCase();
    if (action === 'join' && !/^[A-F0-9]{6}$/.test(code)) {
        roomStatus.textContent = 'Enter a six-character room code.';
        return;
    }
    nameInput.value = name;
    writePreference('last-pilot', name);
    joiningRoom = true;
    refreshCoopUi();
    roomStatus.textContent = 'Connecting…';
    coop.enter(action, name, code);
}

coopName.addEventListener('input', () => coopName.setCustomValidity(''));
createRoom.addEventListener('click', () => enterRoom('create'));
joinRoom.addEventListener('submit', event => {
    event.preventDefault();
    enterRoom('join');
});
function requestRematch() {
    if (role !== 'host' || !peerConnected || reconnecting || pendingFinish) return;
    launchRoom.disabled = true;
    rematchRoom.disabled = true;
    coop.send({ type: 'start' });
}

launchRoom.addEventListener('click', requestRematch);
rematchRoom.addEventListener('click', requestRematch);
for (const button of [leaveCoop, document.getElementById('leave-result-room')]) {
    button.addEventListener('click', () => {
        clearRoom(true);
        state = 'ready';
        finishDisconnect('You left the co-op room.');
    });
}

void fetch('/api/config').then(response => {
    if (!response.ok) throw new Error('Backend unavailable');
    return response.json();
}).then(config => {
    if (typeof config?.coop !== 'boolean') return;
    online = true;
    coopEnabled = config.coop;
    refreshCoopUi();
    if (coopEnabled && state === 'ready' && panelView === 'start') coop.restoreGuest();
    document.querySelector<HTMLElement>('[data-ranking=coop]').hidden = !config.coop;
}).catch(() => {});

function labelMeter(id: string, label: string) {
    const meter = document.getElementById(id);
    meter.title = label;
    meter.setAttribute('aria-label', label);
}

function updateHud() {
    hullIcons.forEach((icon, index) => {
        icon.hidden = index >= maxHull;
        icon.classList.toggle('lost', index >= hull);
    });
    const shielded = role === 'guest' && inMatch ? remoteShield : player.upgrades.has('shield');
    shieldEl.textContent = shielded ? '1' : '0';
    waveEl.textContent = String(wave);
    nodeBalance.textContent = String(balance);
    labelMeter('hull-meter', 'Hull ' + hull + ' of ' + maxHull);
    labelMeter('shield-meter', shielded ? 'Shield charged' : 'Shield offline');
    labelMeter('node-meter', balance + ' node');
    const gun = role === 'guest' && inMatch ? guestGun : player.gun;
    labelMeter('loadout', weapons[gun].name);
    weaponIcon.dataset.icon = gun;

    let hasBadges = false;
    for (const { upgrade, badge } of upgradeBadges) {
        const spec = upgradeSpecs[upgrade];
        const time = role === 'guest' && inMatch ? remoteUpgrades[upgrade] : undefined;
        const active = spec.kind !== 'charge' && (role === 'guest' && inMatch ? time !== undefined : player.upgrades.has(upgrade));
        badge.hidden = !active;
        if (!active) continue;
        hasBadges = true;
        const remaining = time ?? player.upgrades.remaining(upgrade);
        badge.textContent = spec.icon + (remaining ? ' ' + remaining + 's' : '');
        badge.title = spec.name + (remaining ? ' · ' + remaining + 's' : '');
        badge.setAttribute('aria-label', badge.title);
    }
    activeUpgrades.hidden = !hasBadges;
}

function beginWave() {
    spawned = 0;
    nextWaveIn = 90;
    Enemy.reset();
    waveNotice.textContent = wave % 3 === 0 ? 'Wave ' + wave + ' / Dreadnought inbound' : 'Wave ' + wave;
    waveNotice.hidden = false;
    noticeTime = 110;
    updateHud();
}

function resize() {
    const rect = gameCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const aspect = rect.width / rect.height;
    const previousWidth = width;
    const previousHeight = height;
    height = inMatch ? 720 : Math.round(Math.max(720, 600 / aspect));
    width = inMatch ? 1280 : Math.round(height * aspect);
    if (width === previousWidth && height === previousHeight) return;
    gameCanvas.width = width;
    gameCanvas.height = height;
    ctx.imageSmoothingEnabled = false;
    mouseX *= width / previousWidth;
    mouseY *= height / previousHeight;
    player.x *= width / previousWidth;
    player.y *= height / previousHeight;
    player.update();
    Enemy.resize(previousWidth, previousHeight);
    nodes.resize(width / previousWidth, height / previousHeight);
    upgradePickups.resize(width / previousWidth, height / previousHeight);
    escortDrone.resize(width / previousWidth, height / previousHeight);
    bg.resize(width / previousWidth, height / previousHeight);
    grid.resize();
    vignette.resize();
    render();
}

function update() {
    if (inMatch && (!peerConnected || reconnecting)) return;
    const guest = inMatch && role === 'guest';
    if (!guest) player.update();
    if ((spaceHeld || firingPointer !== undefined) && (guest ? guestGun : player.gun) === 'plasma') shoot();
    if (guest) {
        if (!hostPaused && ++networkTick % 3 === 0) sendPilotInput();
        return;
    }
    if (inMatch && role === 'host') {
        wingmate.update(remoteInput.x * width, remoteInput.y * height);
        wingmate.gun = remoteInput.gun;
        const now = performance.now();
        if (remoteInput.fire && now >= wingmateNextShot) {
            wingmateNextShot = now + shotCooldown(wingmate.gun);
            wingmate.makeShot();
        }
        remoteInput.fire = false;
    }
    const displayChanged = player.upgrades.update();
    const collected = nodes.update();
    upgradeOffers.update(player.upgrades);
    const boost = upgradePickups.update();
    if (boost) player.upgrades.activate(boost);
    if (collected || boost) sounds.play('node');
    if (collected) {
        nodePulse?.cancel();
        nodePulse = nodeMeter.animate([
            { transform: 'scale(1)', color: '#ddd5f1' },
            { transform: 'scale(1.24)', color: '#a8efff', offset: 0.27 },
            { transform: 'scale(1)', color: '#ddd5f1' },
        ], { duration: 330, easing: 'ease-out' });
    }
    if (collected > 0 || boost || displayChanged) {
        balance += collected;
        updateHud();
    }
    if (noticeTime > 0 && --noticeTime === 0) waveNotice.hidden = true;
    collisionCooldown = Math.max(0, collisionCooldown - 1);
    const contact = Enemy.updateAll();
    const shot = enemyFire.update();
    if ((contact || shot) && collisionCooldown === 0) {
        collisionCooldown = 36;
        if (player.upgrades.absorbHit()) sounds.play('shield');
        else hull--;
        explosions.add(player.x + player.width / 2, player.y + player.height / 2, hull ? 0.55 : 1.5);
        updateHud();
        if (hull === 0) {
            if (inMatch && role === 'host') {
                pendingFinish = { type: 'finish', score: score.count, wave };
                coop.send(pendingFinish);
            } else {
                leaderboard.record(pilot, score.count);
                if (online) {
                    const finishedRun = runSerial;
                    const status = (message: string) => {
                        if (runSerial === finishedRun) setNetworkStatus(message);
                    };
                    void leaderboard.publish(pilot, score.count, wave).then(
                        () => status('Result saved to Global solo.'),
                        () => status('Global ranking unavailable. Your local score is saved.')
                    );
                }
            }
            sounds.play('death');
            showPanel('finished');
            return;
        }
    }

    escortDrone.update();
    const groups = wave % 3 === 0 ? 4 : Math.min(5 + wave, 12);
    if (spawned < groups && Enemy.trySpawn(wave, spawned)) spawned++;
    if (spawned === groups && Enemy.units.size === 0 && !enemyFire.active && --nextWaveIn === 0) {
        wave++;
        beginWave();
    }
}

function render() {
    bg.render();
    explosions.renderFlash();
    Enemy.renderAll();
    escortDrone.render();
    const shield = inMatch && role === 'guest' ? remoteShield : player.upgrades.has('shield');
    player.render(false, shield);
    if (inMatch) wingmate.render(true, shield);
    nodes.render();
    upgradePickups.render();
    bullets.render();
    enemyFire.render();
    explosions.render();
    if (effects.grid) grid.render();
    vignette.render();
    crtDisplay.render(gameCanvas, effects.crt);
}

function frame(now: number) {
    const onlineHold = inMatch && role === 'host' && (!peerConnected || reconnecting);
    const animate = !onlineHold && state !== 'paused' && state !== 'quick' && state !== 'away';
    if (animate) {
        lag += Math.max(0, Math.min(now - lastFrame, 5 * tick));
        const needsRender = lag >= tick;
        while (lag >= tick) {
            if (state === 'playing') update();
            bg.update();
            player.animate();
            if (inMatch) wingmate.animate();
            if (role !== 'guest' || !inMatch) {
                nodes.updateEffects();
                bullets.update(state === 'playing');
                explosions.update();
            }
            if (inMatch && role === 'host' && state === 'playing' && ++networkTick % 3 === 0) {
                coop.send({ type: 'snapshot', world: captureWorld() });
            }
            lag -= tick;
        }
        if (needsRender) render();
    }

    lastFrame = now;
    requestAnimationFrame(frame);
}

function showPanel(nextState: 'paused' | 'finished', view: PanelView = 'pause') {
    state = nextState;
    if (nextState === 'paused') sendHostPause(true);
    hideMenu(flightMenu);
    awayPause.hidden = true;
    gameCanvas.classList.remove('playing');
    pauseButton.hidden = true;
    waveNotice.hidden = true;

    if (nextState === 'finished') {
        summary.hidden = false;
        summary.textContent = pilot + ' · ' + score.count + ' points · Wave ' + wave;
        startButton.textContent = 'Play again';
    }
    setPanelView(nextState === 'finished' ? 'start' : view);
}

function play() {
    spaceHeld = false;
    firingPointer = undefined;
    state = 'playing';
    sendHostPause(false);
    hideMenu(flightMenu);
    awayPause.hidden = true;
    hideMenu(panelShell);
    centerPanel();
    lag = 0;
    lastFrame = performance.now();
    pauseButton.hidden = false;
    gameCanvas.classList.add('playing');
    waveNotice.hidden = noticeTime <= 0 || (inMatch && role === 'guest');
    gameCanvas.focus();
}

function updateRankingPanel(update: () => void) {
    if (records.hidden || panelShell.hidden || panelShell.inert || reducedMenuMotion.matches) {
        update();
        return;
    }
    const previousSize = panelSize();
    panelResize?.cancel();
    update();
    animatePanelResize(previousSize);
}

function renderRecords() {
    const request = ++rankingRequest;
    const list = document.querySelector<HTMLOListElement>('#record-list');
    const empty = document.getElementById('empty-records');
    rankingStatus.hidden = true;
    for (const button of rankingButtons) button.setAttribute('aria-pressed', String(button.dataset.ranking === ranking));
    if (ranking === 'local') {
        leaderboard.render(list, empty);
        return;
    }
    list.textContent = '';
    empty.hidden = true;
    rankingStatus.textContent = 'Loading global scores…';
    rankingStatus.hidden = false;
    void leaderboard.fetchGlobal(ranking).then(results => {
        if (request !== rankingRequest) return;
        updateRankingPanel(() => {
            rankingStatus.hidden = true;
            leaderboard.render(list, empty, results);
        });
    }, () => {
        if (request !== rankingRequest) return;
        updateRankingPanel(() => {
            rankingStatus.textContent = 'Global ranking is unavailable. Local records still work offline.';
        });
    });
}

for (const button of rankingButtons) button.addEventListener('click', () => {
    ranking = button.dataset.ranking as typeof ranking;
    updateRankingPanel(renderRecords);
});

function aim(event: PointerEvent) {
    const rect = gameCanvas.getBoundingClientRect();
    const point = crtDisplay.scenePoint(
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height
    );
    mouseX = point.x * width;
    mouseY = point.y * height;
}

function shotCooldown(gun: Weapon) {
    const cycling = player.upgrades.has('rapidCycle') ? 0.82 : 1;
    const boost = player.upgrades.has('overdrive') ? 0.62 : 1;
    return weapons[gun].cooldown * cycling * boost;
}

function shoot() {
    const now = performance.now();
    if (state !== 'playing' || now < nextShotAt || (inMatch && (!peerConnected || reconnecting))) return;
    if (inMatch && role === 'guest') {
        if (!hostPaused) {
            sendPilotInput(true);
            nextShotAt = now + 100;
        }
        return;
    }
    nextShotAt = now + shotCooldown(player.gun);
    player.makeShot();
}

form.addEventListener('submit', event => {
    event.preventDefault();
    if (role || reconnecting) return;
    const name = nameInput.value.trim();
    if (!name) {
        nameInput.setCustomValidity('Enter a pilot name.');
        nameInput.reportValidity();
        return;
    }

    sounds.play('menu-select');
    nameInput.value = name;
    writePreference('last-pilot', name);
    startRun(name);
});

function startRun(name: string) {
    runSerial++;
    pilot = name;
    setNetworkStatus('');
    bg.resetScene();
    score.clear();
    bullets.clear();
    nodes.clear();
    balance = 0;
    player.gun = 'laser';
    explosions.clear();
    enemyFire.clear();
    player.upgrades.clear();
    upgradeOffers.reset(player.upgrades);
    upgradePickups.reset();
    escortDrone.reset();
    maxHull = baseHull;
    collisionCooldown = 0;
    wave = 1;
    mouseX = player.x = fit(width * 0.2);
    mouseY = player.y = fit(height / 2);
    hull = maxHull;
    nextShotAt = 0;
    wingmateNextShot = 0;
    networkTick = 0;
    guestGun = wingmate.gun = 'laser';
    wingmate.x = width * 0.2;
    wingmate.y = height * 0.65;
    remoteInput = { x: 0.2, y: 0.65, gun: 'laser', fire: false };
    remoteShield = false;
    remoteUpgrades = {};
    beginWave();
    if (inMatch && role === 'guest') {
        mouseY = wingmate.y;
        waveNotice.hidden = true;
        noticeTime = 0;
    }
    play();
}

function upgradeStatus(upgrade: ShopUpgrade) {
    const spec = upgradeSpecs[upgrade];
    if (spec.kind === 'repair' && hull === maxHull) return 'full';
    if (player.upgrades.has(upgrade)) return spec.kind === 'permanent' ? 'owned' : 'active';
    if (spec.kind === 'permanent' && !upgradeOffers.offers.includes(upgrade)) return 'unavailable';
    return balance < spec.price ? 'unaffordable' : 'available';
}

function renderWorkshop() {
    shopBalance.textContent = balance + ' node';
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

function refreshWeaponControls() {
    for (const button of weaponControls) {
        button.setAttribute('aria-pressed', String(button.dataset.gun === (inMatch && role === 'guest' ? guestGun : player.gun)));
    }
}

function equip(weapon: Weapon) {
    if (inMatch && role === 'guest') guestGun = weapon;
    else player.gun = weapon;
    updateHud();
    refreshWeaponControls();
}

for (const { upgrade, button } of upgradeControls) {
    button.addEventListener('click', () => {
        if (state !== 'paused' || role === 'guest' || upgradeStatus(upgrade) !== 'available') return;
        const spec = upgradeSpecs[upgrade];
        balance -= spec.price;
        sounds.play('menu-buy');
        if (spec.kind === 'repair') hull++;
        else player.upgrades.activate(upgrade);
        if (upgrade === 'reinforcedHull') {
            maxHull++;
            hull++;
        }
        updateHud();
        renderWorkshop();
        if (button.disabled) closeButton.focus({ preventScroll: true });
    });
}

function setPanelView(view: PanelView) {
    const switchingView = !panelShell.hidden && !panelShell.inert && panelView !== view &&
        !reducedMenuMotion.matches;
    const previousSize = switchingView ? panelSize() : undefined;
    if (switchingView || panelShell.hidden || panelShell.inert) panelResize?.cancel();
    panelView = view;
    showMenu(panelShell);
    if (switchingView) {
        panelTransition?.cancel();
        panelTransition = panelContent.animate([
            { opacity: 0.35, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 190, easing: 'ease-out' });
    }
    panel.dataset.view = view;
    title.textContent = view === 'start' ? state === 'finished' ? 'Run complete' : 'Jetrix' : panelTitles[view];
    startView.hidden = view !== 'start';
    pauseView.hidden = view !== 'pause';
    settings.hidden = view !== 'settings';
    records.hidden = view !== 'leaderboard';
    workshop.hidden = view !== 'upgrade';
    leaveCoop.hidden = !inMatch || view !== 'pause';
    coopLobby.hidden = !isLobby(view);
    coopChoice.hidden = view !== 'coop';
    coopDetails.hidden = view !== 'coop-create' && view !== 'coop-join';
    createRoom.hidden = view !== 'coop-create';
    joinRoom.hidden = view !== 'coop-join';
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-panel=upgrade], [data-view=upgrade]'))) {
        button.hidden = inMatch && role === 'guest';
    }
    if (isLobby(view) && !role) coopName.value = nameInput.value;
    refreshCoopUi();
    closeButton.hidden = view === 'start';
    const closeLabel = state === 'paused' ? 'Resume flight' : 'Back';
    closeButton.setAttribute('aria-label', closeLabel);
    closeButton.title = closeLabel;
    panelContent.scrollTop = 0;

    if (view === 'leaderboard') renderRecords();
    if (view === 'upgrade') renderWorkshop();
    if (view === 'pause') refreshWeaponControls();
    if (view === 'start') {
        const focus = !role ? nameInput : role === 'host' && !rematchRoom.disabled ? rematchRoom :
            document.getElementById('leave-result-room');
        focus.focus();
    } else {
        (coopDetails.hidden || coopName.disabled ? closeButton : coopName).focus();
    }
    if (previousSize) animatePanelResize(previousSize);
}

function closePanel() {
    if (state !== 'paused' && panelView === 'start') return;
    sounds.play('menu-back');
    if (state === 'paused') play();
    else {
        if (panelView === 'coop-create' || panelView === 'coop-join') {
            clearRoom(true);
            setPanelView('coop');
        } else setPanelView('start');
    }
}

function pauseFromControls() {
    sounds.play('menu-open');
    showPanel('paused');
}

function openFlightMenu(event: MouseEvent) {
    sounds.play('menu-open');
    state = 'quick';
    sendHostPause(true);
    gameCanvas.classList.remove('playing');
    pauseButton.hidden = true;
    waveNotice.hidden = true;
    showMenu(flightMenu);
    refreshWeaponControls();
    flightMenu.querySelector<HTMLButtonElement>('[data-view=upgrade]').hidden = inMatch && role === 'guest';

    const gutter = 8;
    const gap = 16;
    const { offsetWidth, offsetHeight } = flightMenu;
    const right = event.clientX + gap;
    const left = event.clientX - gap - offsetWidth;
    const x = right + offsetWidth <= window.innerWidth - gutter ? right : left;
    flightMenu.style.left = Math.max(gutter, x) + 'px';
    flightMenu.style.top = Math.max(gutter, Math.min(event.clientY - 42,
        window.innerHeight - offsetHeight - gutter)) + 'px';
}

function releaseFlightMenu(event: MouseEvent) {
    if (state !== 'quick' || event.button !== 2) return;
    const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest('button');
    if (hovered && flightMenu.contains(hovered)) {
        sounds.play('menu-select');
        if (hovered.dataset.view) {
            showPanel('paused', hovered.dataset.view as PanelView);
            return;
        }
        if (hovered.dataset.gun) equip(hovered.dataset.gun as Weapon);
    } else {
        sounds.play('menu-back');
    }
    play();
}

function pauseOnExit() {
    spaceHeld = false;
    firingPointer = undefined;
    if (state !== 'playing' && state !== 'quick') return;
    if (inMatch && state === 'playing') return;
    state = 'away';
    sendHostPause(true);
    hideMenu(flightMenu);
    hideMenu(panelShell);
    centerPanel();
    pauseButton.hidden = true;
    waveNotice.hidden = true;
    awayPause.hidden = false;
    gameCanvas.classList.remove('playing');
}

async function toggleFullscreen() {
    if (fullscreenPending) return;
    fullscreenPending = true;
    displayStatus.hidden = true;

    try {
        if (document.fullscreenElement === gameContainer) await document.exitFullscreen();
        else await gameContainer.requestFullscreen();
    } catch {
        displayStatus.textContent = 'Fullscreen is unavailable in this browser or view.';
        displayStatus.hidden = false;
    } finally {
        fullscreenPending = false;
    }
}

function syncFullscreen() {
    const active = document.fullscreenElement === gameContainer;
    for (const button of fullscreenButtons) {
        button.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
        button.setAttribute('aria-pressed', String(active));
    }
    resize();
}

for (const button of fullscreenButtons) {
    button.addEventListener('click', () => {
        sounds.play('menu-select');
        void toggleFullscreen();
    });
}
document.addEventListener('fullscreenchange', syncFullscreen);

const gridOptions = document.createElement('fieldset');
gridOptions.className = 'settings-group';
const gridLegend = document.createElement('legend');
gridLegend.textContent = 'Grid';
gridOptions.append(gridLegend);
effectOptions.append(gridOptions);

for (const id of effectIds) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = id;
    input.checked = effects[id];
    input.addEventListener('change', () => {
        sounds.play('menu-select');
        setEffect(id, input.checked);
        crt.hidden = !effects.crt;
        render();
    });
    label.append(input, visualEffects[id]);
    (id === 'grid' ? gridOptions : effectOptions).append(label);
}

const gridPatterns = [
    { id: 'dot', label: 'Dot' },
    { id: 'cell', label: 'Cell' },
    { id: 'pix', label: 'Pixel' },
];
const gridPatternLabel = document.createElement('label');
const gridPattern = document.createElement('select');
gridPattern.name = 'grid-pattern';
for (const pattern of gridPatterns) {
    gridPattern.add(new Option(pattern.label, pattern.id));
}
const savedPattern = readPreference('effect.grid-pattern');
gridPattern.value = gridPatterns.some(pattern => pattern.id === savedPattern) ? savedPattern : 'pix';
gridPattern.addEventListener('change', () => {
    writePreference('effect.grid-pattern', gridPattern.value);
    if (grid.patterns.has(gridPattern.value)) grid.set(gridPattern.value);
    render();
});
gridPatternLabel.append('Grid pattern', gridPattern);
gridOptions.append(gridPatternLabel);

for (const setting of [
    { key: 'grid-opacity', label: 'Grid opacity', defaultValue: '70', min: 0, max: 100, apply: (value: number) => { grid.opacity = value; } },
    { key: 'grid-scale', label: 'Grid size', defaultValue: '90', min: 50, max: 200, apply: (value: number) => grid.setScale(value) },
]) {
    const label = document.createElement('label');
    label.className = 'effect-range';
    const input = document.createElement('input');
    input.type = 'range';
    input.name = setting.key;
    input.min = String(setting.min);
    input.max = String(setting.max);
    input.step = '5';
    const saved = readPreference('effect.' + setting.key);
    input.value = saved && Number.isFinite(Number(saved)) ? saved : setting.defaultValue;

    const update = () => {
        setting.apply(input.valueAsNumber / 100);
        input.setAttribute('aria-valuetext', input.value + '%');
    };
    update();
    input.addEventListener('input', () => {
        update();
        writePreference('effect.' + setting.key, input.value);
        render();
    });
    label.append(setting.label, input);
    gridOptions.append(label);
}

for (const button of Array.from(panel.querySelectorAll<HTMLButtonElement>('button[data-panel]'))) {
    button.addEventListener('click', () => {
        sounds.play('menu-select');
        setPanelView(button.dataset.panel as PanelView);
    });
}
for (const button of weaponControls) {
    button.addEventListener('click', () => {
        if (state === 'paused') {
            sounds.play('menu-select');
            equip(button.dataset.gun as Weapon);
        }
    });
}
crt.hidden = !effects.crt;
nameInput.value = (readPreference('last-pilot') ?? '').trim().slice(0, nameInput.maxLength);

nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
closeButton.addEventListener('click', closePanel);
panelShell.addEventListener('click', event => {
    if (event.target === panelShell) closePanel();
});
awayPause.addEventListener('click', play);
pauseButton.addEventListener('click', pauseFromControls);

let lastHoverSound = -Infinity;
for (const menu of [panel, flightMenu]) {
    menu.addEventListener('pointerover', event => {
        const button = (event.target as Element).closest('button:not(:disabled)');
        if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
        const now = performance.now();
        if (now - lastHoverSound < 75) return;
        lastHoverSound = now;
        sounds.play('menu-hover');
    });
}

gameCanvas.addEventListener('pointermove', event => {
    if (state === 'playing') aim(event);
});
gameCanvas.addEventListener('pointerdown', event => {
    if (state !== 'playing' || event.button !== 0 || firingPointer !== undefined) return;
    firingPointer = event.pointerId;
    aim(event);
    if (!inMatch || (role === 'host' && peerConnected && !reconnecting)) player.update();
    shoot();
});
function releaseFiringPointer(event: PointerEvent) {
    if (event.pointerId === firingPointer) firingPointer = undefined;
}
window.addEventListener('pointerup', releaseFiringPointer, true);
window.addEventListener('pointercancel', releaseFiringPointer, true);
window.addEventListener('mouseup', event => {
    if (event.button === 0) firingPointer = undefined;
}, true);
gameCanvas.addEventListener('mousedown', event => {
    if (state !== 'playing' || event.button !== 2) return;
    event.preventDefault();
    openFlightMenu(event);
});
gameContainer.addEventListener('contextmenu', event => {
    if (state === 'playing' || state === 'quick' || event.target === gameCanvas) event.preventDefault();
});
window.addEventListener('mouseup', releaseFlightMenu);
document.documentElement.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') pauseOnExit();
});
document.documentElement.addEventListener('pointerenter', event => {
    if (state === 'away' && event.pointerType === 'mouse' && event.buttons === 0 && !document.hidden) {
        aim(event);
        play();
    }
});
document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseOnExit();
});
window.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'f' && !event.repeat && !event.isComposing &&
        !event.ctrlKey && !event.metaKey && !event.altKey &&
        !(event.target instanceof Element &&
            event.target.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]'))) {
        event.preventDefault();
        void toggleFullscreen();
    } else if (event.key === 'Escape') {
        if (state === 'playing') pauseFromControls();
        else if (state === 'quick') showPanel('paused');
        else if (state === 'away') play();
        else closePanel();
    } else if ((state === 'playing' || state === 'paused') && /^Digit[1-3]$/.test(event.code)) {
        equip(weaponOrder[Number(event.code.slice(-1)) - 1]);
    } else if (event.code === 'Space' && state === 'playing' && event.target === gameCanvas) {
        event.preventDefault();
        if (event.repeat) return;
        spaceHeld = true;
        shoot();
    }
});
window.addEventListener('keyup', event => {
    if (event.code === 'Space') spaceHeld = false;
});
window.addEventListener('blur', pauseOnExit);

for (const { id } of gridPatterns) {
    void grid.load(id, './assets/img/' + id + 'pat.png').then(() => {
        if (gridPattern.value !== id) return;
        grid.set(id);
        render();
    });
}
sounds.load('explosion', './assets/audio/explosion.wav');
for (const sound of ['laser', 'plasma', 'tesla', 'node', 'shield',
    'menu-open', 'menu-hover', 'menu-select', 'menu-back', 'menu-buy']) {
    sounds.load(sound, './assets/audio/jetrix-' + sound + '.wav');
}
sounds.load('death', './assets/audio/death.wav');

new ResizeObserver(resize).observe(gameCanvas);
resize();
render();
requestAnimationFrame(frame);
