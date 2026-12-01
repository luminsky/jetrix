import { effectRandom } from '../render/effect-random';
import { drawSprite, playerSprites } from '../render/sprites';
import { bossForWave } from '../config/enemies';
import { GuestWorld } from '../net/guest-world';
import { bindWorkshop } from '../ui/workshop';
import { bindControls, GameState } from '../input/controls';
import { createHud } from '../ui/hud';
import { bindDisplaySettings } from '../ui/display-settings';
import { renderScene } from '../render/scene';
import { captureWorld } from '../net/capture-world';
import { FixedClock } from './clock';
import { Flight } from './flight';
import { GameWorld } from './world';
import { fit } from '../input/aim';
import { width, height, gameCanvas, clearHalos, resizeCanvas } from '../render/canvas';
import { Grid, Vignette } from '../render/foreground';
import { Background } from '../render/background';
import { CrtDisplay } from '../render/crt';
import { readPreference, writePreference } from '../services/preferences';
import { sharedSounds } from '../net/world-snapshot';
import { CoopClient, PilotInput, Role, RoomEvent } from '../net/coop';
import { Leaderboard } from '../services/leaderboard';
import { Weapon } from '../config/weapons';
import { Sounds } from '../services/sounds';
import { Score } from '../systems/score';

export function startGame() {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let frameId: number;
    const crtCanvas = document.querySelector<HTMLCanvasElement>('#crt-display');
    const gameContainer = document.getElementById('game-container');
    const scoreEl = document.getElementById('score');
    const sounds = new Sounds();
    const score = new Score(value => scoreEl.textContent = String(value));
    const aimTarget = { x: 300, y: fit(height / 2) };
    let mouseAnchor: { x: number; y: number; shipX: number; shipY: number } | undefined;
    let workshopZoom: Animation | undefined;
    let closingWorkshop = false;
    let lockingMouse = false;
    const game = new GameWorld(aimTarget, score, sounds, () => inMatch, () => role === 'host');
    const { player, wingmate, nodes, enemyFire, explosions, bullets, upgradePickups, escortDrone } = game;
    const bg = new Background(player);
    const grid = new Grid();
    const vignette = new Vignette();
    const crtDisplay = new CrtDisplay(crtCanvas, render, signal);
    const layers = { bg, grid, vignette, crtDisplay };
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
    }, { signal });
    gameContainer.addEventListener('pointerleave', centerPanel, { signal });
    const startView = document.getElementById('start-view');
    const pauseView = document.getElementById('pause-view');
    const awayPause = document.getElementById('away-pause');
    const closeButton = document.getElementById('close-panel');
    const weaponControls = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-gun]'));
    const title = document.getElementById('panel-title');
    const form = document.querySelector<HTMLFormElement>('#start-form');
    const nameInput = document.querySelector<HTMLInputElement>('#pilot-name');
    const startButton = document.querySelector<HTMLButtonElement>('#start-button');
    const pauseHint = document.getElementById('pause-hint');
    const records = document.getElementById('records');
    const summary = document.getElementById('run-summary');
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
    const queuedSounds: string[] = [];
    sounds.onPlay = name => {
        if (inMatch && role === 'host' && sharedSounds.includes(name) && queuedSounds.length < 16) queuedSounds.push(name);
    };
    let guestGun: Weapon = 'laser';
    let lastGuestInputTick = 0;
    let remoteInput: PilotInput = { x: 0.2, y: 0.65, gun: 'laser', fire: false };
    const coop = new CoopClient<unknown>(onRoomEvent);
    const workshop = document.getElementById('workshop');
    const settings = document.getElementById('settings');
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
    }, { signal });
    audioVolume.addEventListener('input', () => {
        syncAudio();
        writePreference('audio.volume', audioVolume.value);
    }, { signal });
    const hud = createHud();
    const flight = new Flight(game, {
        collected: hud.pulse,
        hudChanged: updateHud,
        noticeExpired: () => { waveNotice.hidden = true; },
        waveStarted(waveNumber) {
            waveNotice.textContent = waveNumber % 3 === 0 ? 'Wave ' + waveNumber + ' / ' + ({ boss: 'Dreadnought', bastion: 'Bastion', reaper: 'Reaper' })[bossForWave(waveNumber)] + ' inbound' : 'Wave ' + waveNumber;
            waveNotice.hidden = false;
        },
        finished: finishFlight,
    });
    const renderWorkshop = bindWorkshop(flight, player, signal,
        () => state === 'paused' && role !== 'guest',
        () => { sounds.play('menu-buy'); updateHud(); },
        () => panel.focus({ preventScroll: true }));
    const waveNotice = document.getElementById('wave-notice');

    type PanelView = 'start' | 'pause' | 'upgrade' | 'settings' | 'leaderboard' | 'coop' | 'coop-create' | 'coop-join';
    const panelTitles: Record<Exclude<PanelView, 'start'>, string> = {
        pause: 'Paused', upgrade: 'Upgrade', settings: 'Settings', leaderboard: 'Leaderboard', coop: 'Co-op',
        'coop-create': 'Create room', 'coop-join': 'Join room',
    };
    let panelView: PanelView = 'start';
    let state: GameState = 'ready';
    let pilot = '';
    const clock = new FixedClock();
    const guestWorld = new GuestWorld(game, flight,
        () => role === 'guest' && inMatch && !hostPaused && !reconnecting && peerConnected, updateHud);

    function sendPilotInput(fire = false, held = false) {
        const clamp = (value: number) => Math.max(0, Math.min(1, value));
        coop.send({ type: 'input', x: clamp(aimTarget.x / width), y: clamp(aimTarget.y / height), gun: guestGun, fire, held });
    }

    function sendHostPause(paused: boolean) {
        if (!inMatch || role !== 'host') return;
        hostPaused = paused;
        refreshFlightStatus();
        remoteInput.fire = remoteInput.held = false;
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
        startRun(names.join(' + '));
        refreshFlightStatus();
    }

    function showTeamResult(result: { score: number; wave: number; saved: boolean }) {
        if (role === 'guest' && state !== 'finished') sounds.play('death');
        score.set(result.score);
        flight.wave = result.wave;
        flight.hull = 0;
        pendingFinish = undefined;
        inMatch = false;
        hostPaused = false;
        refreshFlightStatus();
        updateHud();
        setNetworkStatus(result.saved ? 'Team result saved to Global co-op.' : 'Global ranking unavailable.');
        showPanel('finished');
    }

    function onRoomEvent(event: RoomEvent<unknown>) {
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
                if (!peerConnected) {
                    resetFiring();
                    remoteInput.fire = remoteInput.held = false;
                }
                refreshCoopUi();
                refreshFlightStatus();
                break;
            case 'reconnecting':
                reconnecting = true;
                peerConnected = false;
                remoteInput.fire = remoteInput.held = false;
                resetFiring();
                if (!role) setPanelView('coop-join');
                roomStatus.textContent = 'Reconnecting to your room…';
                refreshCoopUi();
                refreshFlightStatus();
                break;
            case 'resumed':
                guestWorld.resetClock();
                reconnecting = false;
                hostPaused = event.paused;
                if (event.active && !inMatch && role === 'guest') {
                    startRoomRun(event.names);
                    hostPaused = event.paused;
                }
                if (event.world && role === 'guest' && inMatch) {
                    guestWorld.apply(event.world, hostPaused);
                    if (hostPaused) render();
                }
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
                if (state === 'playing' && peerConnected && !reconnecting) {
                    lastGuestInputTick = flight.flightTick;
                    remoteInput = { ...event, fire: event.fire || remoteInput.fire };
                }
                break;
            case 'snapshot':
                if (inMatch && role === 'guest') guestWorld.apply(event.world, hostPaused);
                break;
            case 'pause':
                guestWorld.stopBlending();
                hostPaused = event.paused;
                if (hostPaused) render();
                resetFiring();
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
        pauseHint.hidden = true;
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

    coopName.addEventListener('input', () => coopName.setCustomValidity(''), { signal });
    createRoom.addEventListener('click', () => enterRoom('create'), { signal });
    joinRoom.addEventListener('submit', event => {
        event.preventDefault();
        enterRoom('join');
    }, { signal });
    function requestRematch() {
        if (role !== 'host' || !peerConnected || reconnecting || pendingFinish) return;
        launchRoom.disabled = true;
        rematchRoom.disabled = true;
        coop.send({ type: 'start' });
    }

    launchRoom.addEventListener('click', requestRematch, { signal });
    rematchRoom.addEventListener('click', requestRematch, { signal });
    for (const button of [leaveCoop, document.getElementById('leave-result-room')]) {
        button.addEventListener('click', () => {
            clearRoom(true);
            state = 'ready';
            finishDisconnect('You left the co-op room.');
        }, { signal });
    }

    void fetch('/api/config', { signal }).then(response => {
        if (!response.ok) throw new Error('Backend unavailable');
        return response.json();
    }).then(config => {
        if (signal.aborted || typeof config?.coop !== 'boolean') return;
        online = true;
        coopEnabled = config.coop;
        refreshCoopUi();
        if (coopEnabled && state === 'ready' && panelView === 'start') coop.restoreGuest();
        document.querySelector<HTMLElement>('[data-ranking=coop]').hidden = !config.coop;
    }).catch(() => {});

    function updateHud() {
        const guest = inMatch && role === 'guest';
        hud.update(flight, player.upgrades, guest ? guestGun : player.gun,
            guest ? guestWorld.remoteShield : player.upgrades.has('shield'), guest ? guestWorld.remoteUpgrades : undefined);
    }

    function sizeWorldForRun() {
        const rect = gameContainer.getBoundingClientRect();
        const aspect = rect.width && rect.height ? rect.width / rect.height : 16 / 9;
        if (resizeCanvas(aspect, inMatch)) {
            bg.resize();
            grid.resize();
            vignette.resize();
        }
        resize();
    }

    function resize() {
        const rect = gameContainer.getBoundingClientRect();
        const scale = Math.min(rect.width / width, rect.height / height);
        for (const canvas of [gameCanvas, crtCanvas]) {
            canvas.style.width = width * scale + 'px';
            canvas.style.height = height * scale + 'px';
        }
    }

    function update() {
        if (inMatch && (!peerConnected || reconnecting)) return;
        const pressed = controls.consumeShot();
        const held = controls.held;
        if (inMatch && role === 'guest') {
            networkTick++;
            if (!hostPaused && (pressed || networkTick % 3 === 0)) sendPilotInput(pressed, held);
            return;
        }

        flight.step(aimTarget.x, aimTarget.y, pressed, held, width, height,
            inMatch && role === 'host' ? remoteInput : undefined, lastGuestInputTick);
    }

    function finishFlight() {
        if (inMatch && role === 'host') {
            pendingFinish = { type: 'finish', score: score.count, wave: flight.wave };
            coop.send(pendingFinish);
        } else {
            leaderboard.record(pilot, score.count);
            if (online) {
                const finishedRun = runSerial;
                const status = (message: string) => {
                    if (!signal.aborted && runSerial === finishedRun) setNetworkStatus(message);
                };
                void leaderboard.publish(pilot, score.count, flight.wave).then(
                    () => status('Result saved to Global solo.'),
                    () => status('Global ranking unavailable. Your local score is saved.')
                );
            }
        }
        sounds.play('death');
        showPanel('finished');
    }

    function render() {
        const shield = inMatch && role === 'guest' ? guestWorld.remoteShield : player.upgrades.has('shield');
        renderScene(game, layers, guestWorld.fraction(performance.now()), inMatch, shield);
    }

    function advanceFrame() {
        const playing = state === 'playing';
        if (playing) update();
        bg.update();
        player.animate();
        if (inMatch) wingmate.animate();
        if (role !== 'guest' || !inMatch) {
            nodes.updateEffects();
            if (!playing) bullets.update(false);
            explosions.update();
        }
        if (inMatch && role === 'host' && state === 'playing' && ++networkTick % 3 === 0) {
            coop.send({ type: 'snapshot', world: captureWorld(game, flight, queuedSounds) });
        }
    }

    function frame(now: number) {
        const onlineHold = inMatch && (!peerConnected || reconnecting || (role === 'guest' && hostPaused));
        const animate = !onlineHold && state !== 'paused' && state !== 'quick' && state !== 'away';
        if (clock.advance(now, animate, advanceFrame)) render();
        if (!signal.aborted) frameId = requestAnimationFrame(frame);
    }

    function showPanel(nextState: 'paused' | 'finished', view: PanelView = 'pause') {
        resetFiring();
        state = nextState;
        if (nextState === 'paused') sendHostPause(true);
        hideMenu(flightMenu);
        awayPause.hidden = true;
        gameCanvas.classList.remove('playing');
        pauseHint.hidden = true;
        waveNotice.hidden = true;

        if (nextState === 'finished') {
            summary.hidden = false;
            summary.textContent = pilot + ' · ' + score.count + ' points · Wave ' + flight.wave;
            startButton.textContent = 'Play again';
        }
        setPanelView(nextState === 'finished' ? 'start' : view);
    }

    function lockMouse() {
        if (lockingMouse || document.pointerLockElement || !gameCanvas.requestPointerLock ||
            !window.matchMedia('(any-pointer: fine)').matches) return;
        lockingMouse = true;
        try {
            Promise.resolve(gameCanvas.requestPointerLock()).catch(() => { lockingMouse = false; });
        } catch {
            lockingMouse = false;
        }
    }

    function releaseMouse() {
        if (document.pointerLockElement === gameCanvas) document.exitPointerLock();
    }

    document.addEventListener('pointerlockchange', () => {
        lockingMouse = false;
        mouseAnchor = undefined;
        if (document.pointerLockElement === gameCanvas) {
            if (state !== 'playing' && !closingWorkshop) releaseMouse();
        } else if (state === 'playing') pauseFromControls();
    }, { signal });
    document.addEventListener('pointerlockerror', () => { lockingMouse = false; }, { signal });
    gameCanvas.addEventListener('click', () => {
        if (state === 'playing') lockMouse();
    }, { signal });
    gameCanvas.addEventListener('mousemove', event => {
        if (state !== 'playing' || document.pointerLockElement !== gameCanvas) return;
        const rect = gameCanvas.getBoundingClientRect();
        const ship = inMatch && role === 'guest' ? wingmate : player;
        aimTarget.x = Math.max(0, Math.min(width - ship.width, aimTarget.x + event.movementX * width / rect.width));
        aimTarget.y = Math.max(0, Math.min(height - ship.height, aimTarget.y + event.movementY * height / rect.height));
    }, { signal });

    function play() {
        const ship = inMatch && role === 'guest' ? wingmate : player;
        aimTarget.x = ship.x;
        aimTarget.y = ship.y;
        mouseAnchor = undefined;
        lockMouse();
        resetFiring();
        state = 'playing';
        sendHostPause(false);
        hideMenu(flightMenu);
        awayPause.hidden = true;
        hideMenu(panelShell);
        centerPanel();
        clock.reset(performance.now());
        pauseHint.hidden = false;
        gameCanvas.classList.add('playing');
        waveNotice.hidden = flight.noticeTime <= 0 || (inMatch && role === 'guest');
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
            if (signal.aborted || request !== rankingRequest) return;
            updateRankingPanel(() => {
                rankingStatus.hidden = true;
                leaderboard.render(list, empty, results);
            });
        }, () => {
            if (signal.aborted || request !== rankingRequest) return;
            updateRankingPanel(() => {
                rankingStatus.textContent = 'Global ranking is unavailable. Local records still work offline.';
            });
        });
    }

    for (const button of rankingButtons) button.addEventListener('click', () => {
        ranking = button.dataset.ranking as typeof ranking;
        updateRankingPanel(renderRecords);
    }, { signal });

    function aim(event: PointerEvent) {
        if (document.pointerLockElement === gameCanvas) return;
        const rect = gameCanvas.getBoundingClientRect();
        const point = crtDisplay.scenePoint(
            (event.clientX - rect.left) / rect.width,
            (event.clientY - rect.top) / rect.height
        );
        const ship = inMatch && role === 'guest' ? wingmate : player;
        const x = point.x * width - ship.width / 2;
        const y = point.y * height - ship.height / 2;
        if (event.pointerType === 'mouse') {
            // Map both remaining mouse ranges to the full playfield if capture is unavailable.
            const px = Math.max(0, Math.min(1, point.x));
            const py = Math.max(0, Math.min(1, point.y));
            if (!mouseAnchor) mouseAnchor = { x: px, y: py, shipX: aimTarget.x, shipY: aimTarget.y };
            const project = (value: number, origin: number, start: number, limit: number) =>
                value < origin ? start * value / origin :
                    start + (limit - start) * (value - origin) / Math.max(0.0001, 1 - origin);
            aimTarget.x = project(px, mouseAnchor.x, mouseAnchor.shipX, width - ship.width);
            aimTarget.y = project(py, mouseAnchor.y, mouseAnchor.shipY, height - ship.height);
        } else {
            mouseAnchor = undefined;
            aimTarget.x = x;
            aimTarget.y = y;
        }
        aimTarget.x = Math.max(0, Math.min(width - ship.width, aimTarget.x));
        aimTarget.y = Math.max(0, Math.min(height - ship.height, aimTarget.y));
    }

    function resetFiring() {
        controls.reset();
        if (inMatch && role === 'guest' && peerConnected && !hostPaused) sendPilotInput();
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
    }, { signal });

    function startRun(name: string) {
        runSerial++;
        player.model = Math.floor(effectRandom() * playerSprites.length);
        wingmate.model = (player.model + 1 + Math.floor(effectRandom() * 2)) % playerSprites.length;
        guestWorld.resetClock();
        pilot = name;
        sizeWorldForRun();
        setNetworkStatus('');
        bg.resetScene();
        score.clear();
        bullets.clear();
        nodes.clear();
        flight.reset();
        player.gun = 'laser';
        explosions.clear();
        enemyFire.clear();
        player.upgrades.clear();
        flight.upgradeOffers.reset(player.upgrades);
        upgradePickups.reset();
        escortDrone.reset();
        aimTarget.x = player.x = fit(width * 0.2);
        aimTarget.y = player.y = fit(height / 2);
        lastGuestInputTick = 0;
        networkTick = 0;
        guestGun = wingmate.gun = 'laser';
        wingmate.x = width * 0.2;
        wingmate.y = height * 0.65;
        remoteInput = { x: 0.2, y: 0.65, gun: 'laser', fire: false };
        guestWorld.remoteShield = false;
        guestWorld.remoteUpgrades = {};
        flight.beginWave();
        if (inMatch && role === 'guest') {
            aimTarget.y = wingmate.y;
            waveNotice.hidden = true;
            flight.noticeTime = 0;
        }
        play();
        if (document.hidden) pauseOnExit(true);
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

    function setPanelView(view: PanelView) {
        closingWorkshop = false;
        workshopZoom?.cancel();
        workshopZoom = undefined;
        releaseMouse();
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
        const gameTab = view === 'start' || view === 'pause';
        const tabs = document.getElementById('menu-tabs');
        tabs.hidden = !gameTab && view !== 'settings' && view !== 'leaderboard';
        for (const tab of Array.from(tabs.querySelectorAll<HTMLButtonElement>('button'))) {
            tab.setAttribute('aria-current', tab.dataset.panel === (gameTab ? 'game' : view) ? 'page' : 'false');
        }
        document.getElementById('instructions').hidden = !gameTab;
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
        if (view === 'upgrade') {
            renderWorkshop();
            const portrait = workshop.querySelector<HTMLCanvasElement>('.workshop-sprite');
            const brush = portrait.getContext('2d');
            brush.clearRect(0, 0, portrait.width, portrait.height);
            drawSprite(brush, playerSprites[player.model], 0, 0, portrait.width, portrait.height);
            if (!reducedMenuMotion.matches) {
                const sprite = workshop.querySelector<HTMLElement>('.workshop-sprite');
                const target = sprite.getBoundingClientRect();
                const canvas = gameCanvas.getBoundingClientRect();
                const x = canvas.left + (player.x + player.width / 2) * canvas.width / width;
                const y = canvas.top + (player.y + player.height / 2) * canvas.height / height;
                const dx = x - target.left - target.width / 2;
                const dy = y - target.top - target.height / 2;
                const scale = player.width * canvas.width / width / target.width;
                sprite.getAnimations().forEach(animation => animation.cancel());
                workshopZoom = sprite.animate([
                    { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
                    { transform: 'none' },
                ], { duration: 640, easing: 'cubic-bezier(.22,.8,.22,1)' });
            }
        }
        if (view === 'pause') refreshWeaponControls();
        if (view === 'start') {
            const focus = !role ? nameInput : role === 'host' && !rematchRoom.disabled ? rematchRoom :
                document.getElementById('leave-result-room');
            focus.focus();
        } else {
            (coopDetails.hidden || coopName.disabled ? panel : coopName).focus();
        }
        if (previousSize) animatePanelResize(previousSize);
    }

    function closePanel() {
        if (closingWorkshop || (state !== 'paused' && panelView === 'start')) return;
        sounds.play('menu-back');
        if (state === 'paused' && panelView === 'upgrade' && workshopZoom && !reducedMenuMotion.matches) {
            closingWorkshop = true;
            panelShell.inert = true;
            lockMouse();
            workshopZoom.reverse();
            workshopZoom.onfinish = () => {
                closingWorkshop = false;
                panelShell.hidden = true;
                panelShell.inert = false;
                play();
                if (document.hidden || !document.hasFocus()) pauseOnExit(true);
            };
        } else if (state === 'paused') play();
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
        resetFiring();
        state = 'quick';
        releaseMouse();
        sendHostPause(true);
        gameCanvas.classList.remove('playing');
        pauseHint.hidden = true;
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

    function pauseOnExit(hostAway = false) {
        resetFiring();
        if (state !== 'playing' && state !== 'quick') return;
        if (inMatch && state === 'playing' && !(hostAway && role === 'host')) return;
        state = 'away';
        releaseMouse();
        sendHostPause(true);
        hideMenu(flightMenu);
        hideMenu(panelShell);
        centerPanel();
        pauseHint.hidden = true;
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
            button.title = active ? 'Exit fullscreen' : 'Fullscreen';
            button.setAttribute('aria-label', button.title);
            button.setAttribute('aria-pressed', String(active));
        }
        resize();
    }

    for (const button of fullscreenButtons) {
        button.addEventListener('click', () => {
            sounds.play('menu-select');
            void toggleFullscreen();
        }, { signal });
    }
    document.addEventListener('fullscreenchange', syncFullscreen, { signal });

    for (const button of Array.from(panel.querySelectorAll<HTMLButtonElement>('button[data-panel]'))) {
        button.addEventListener('click', () => {
            sounds.play('menu-select');
            setPanelView(button.dataset.panel === 'game' ? (state === 'paused' ? 'pause' : 'start') : button.dataset.panel as PanelView);
            if (button.closest('#menu-tabs')) button.focus();
        }, { signal });
    }
    for (const button of weaponControls) {
        button.addEventListener('click', () => {
            if (state === 'paused') {
                sounds.play('menu-select');
                equip(button.dataset.gun as Weapon);
            }
        }, { signal });
    }
    nameInput.value = (readPreference('last-pilot') ?? '').trim().slice(0, nameInput.maxLength);

    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''), { signal });
    closeButton.addEventListener('click', closePanel, { signal });
    panelShell.addEventListener('click', event => {
        if (event.target === panelShell) closePanel();
    }, { signal });
    awayPause.addEventListener('click', play, { signal });

    let lastHoverSound = -Infinity;
    for (const menu of [panel, flightMenu]) {
        menu.addEventListener('pointerover', event => {
            const button = (event.target as Element).closest('button:not(:disabled)');
            if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
            const now = performance.now();
            if (now - lastHoverSound < 75) return;
            lastHoverSound = now;
            sounds.play('menu-hover');
        }, { signal });
    }

    bindDisplaySettings(grid, render, () => sounds.play('menu-select'), signal);

    const controls = bindControls(gameCanvas, gameContainer, signal, {
        state: () => state,
        currentWeapon: () => inMatch && role === 'guest' ? guestGun : player.gun,
        toggleUpgrade: () => {
            if (state === 'paused' && panelView === 'upgrade') closePanel();
            else if (state === 'playing' && (!inMatch || role !== 'guest')) showPanel('paused', 'upgrade');
        },
        canFire: () => !inMatch || (peerConnected && !reconnecting && !hostPaused),
        aim, openFlightMenu, releaseFlightMenu, pauseOnExit, play, toggleFullscreen,
        pauseFromControls, pauseQuickMenu: () => showPanel('paused'), closePanel, equip,
    });

    sounds.load('explosion', './assets/audio/explosion.wav');
    for (const sound of ['laser', 'plasma', 'tesla', 'node', 'shield',
        'menu-open', 'menu-hover', 'menu-select', 'menu-back', 'menu-buy']) {
        sounds.load(sound, './assets/audio/jetrix-' + sound + '.wav');
    }
    sounds.load('death', './assets/audio/death.wav');

    const viewportObserver = new ResizeObserver(resize);
    viewportObserver.observe(gameContainer);
    sizeWorldForRun();
    render();
    frameId = requestAnimationFrame(frame);

    function disposeGame() {
        if (signal.aborted) return;
        lifetime.abort();
        workshopZoom?.cancel();
        releaseMouse();
        cancelAnimationFrame(frameId);
        viewportObserver.disconnect();
        coop.disconnect();
        sounds.dispose();
        clearHalos();
        panelTransition?.cancel();
        panelResize?.cancel();
        hud.dispose();
        for (const menu of [panelShell, flightMenu]) {
            menuExits.get(menu)?.cancel();
            menu.inert = false;
        }
    }

    window.addEventListener('pagehide', event => {
        if (event.persisted) pauseOnExit(true);
        else disposeGame();
    }, { signal });
    return disposeGame;
}
