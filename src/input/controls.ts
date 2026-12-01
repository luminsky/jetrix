import type { Weapon } from '../config/weapons';

export type GameState = 'ready' | 'playing' | 'quick' | 'paused' | 'away' | 'finished';

interface ControlActions {
    state(): GameState;
    currentWeapon(): Weapon;
    toggleUpgrade(): void;
    canFire(): boolean;
    aim(event: PointerEvent): void;
    openFlightMenu(event: MouseEvent): void;
    releaseFlightMenu(event: MouseEvent): void;
    pauseOnExit(away?: boolean): void;
    play(): void;
    toggleFullscreen(): Promise<void>;
    pauseFromControls(): void;
    pauseQuickMenu(): void;
    closePanel(): void;
    equip(weapon: Weapon): void;
}

const weaponOrder: Weapon[] = ['laser', 'plasma', 'tesla'];

export function bindControls(gameCanvas: HTMLCanvasElement, gameContainer: HTMLElement, signal: AbortSignal, actions: ControlActions) {
    const { state, canFire, aim, openFlightMenu, releaseFlightMenu, pauseOnExit, play,
        toggleFullscreen, pauseFromControls, pauseQuickMenu, closePanel, equip } = actions;
    let menuTimer: number | undefined;
    let shotRequested = false;
    let spaceHeld = false;
    let firingPointer: number | undefined;

    function requestShot() {
        if (canFire()) shotRequested = true;
    }

    gameCanvas.addEventListener('pointermove', event => {
        if (state() === 'playing') aim(event);
    }, { signal });
    gameCanvas.addEventListener('pointerdown', event => {
        if (state() !== 'playing' || event.button !== 0 || firingPointer !== undefined) return;
        firingPointer = event.pointerId;
        aim(event);
        requestShot();
    }, { signal });
    function releaseFiringPointer(event: PointerEvent) {
        if (event.pointerId === firingPointer) firingPointer = undefined;
    }
    window.addEventListener('pointerup', releaseFiringPointer, { capture: true, signal });
    window.addEventListener('pointercancel', releaseFiringPointer, { capture: true, signal });
    window.addEventListener('mouseup', event => {
        if (event.button === 0) firingPointer = undefined;
    }, { capture: true, signal });
    gameCanvas.addEventListener('mousedown', event => {
        if (state() !== 'playing' || event.button !== 2) return;
        event.preventDefault();
        window.clearTimeout(menuTimer);
        menuTimer = window.setTimeout(() => {
            menuTimer = undefined;
            if (state() === 'playing') openFlightMenu(event);
        }, 220);
    }, { signal });
    gameContainer.addEventListener('contextmenu', event => {
        if (state() === 'playing' || state() === 'quick' || event.target === gameCanvas) event.preventDefault();
    }, { signal });
    window.addEventListener('mouseup', event => {
        if (event.button !== 2) return;
        if (menuTimer !== undefined) {
            window.clearTimeout(menuTimer);
            menuTimer = undefined;
            if (state() === 'playing') equip(weaponOrder[(weaponOrder.indexOf(actions.currentWeapon()) + 1) % weaponOrder.length]);
        } else releaseFlightMenu(event);
    }, { signal });
    signal.addEventListener('abort', () => window.clearTimeout(menuTimer), { once: true });
    document.documentElement.addEventListener('pointerleave', event => {
        if (state() === 'quick' && event.pointerType === 'mouse') pauseOnExit();
    }, { signal });
    document.documentElement.addEventListener('pointerenter', event => {
        if (state() === 'away' && event.pointerType === 'mouse' && event.buttons === 0 && !document.hidden && document.hasFocus()) {
            play();
            aim(event);
        }
    }, { signal });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pauseOnExit(true);
    }, { signal });
    window.addEventListener('keydown', event => {
        if (event.key.toLowerCase() === 'f' && !event.repeat && !event.isComposing &&
            !event.ctrlKey && !event.metaKey && !event.altKey &&
            !(event.target instanceof Element &&
                event.target.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]'))) {
            event.preventDefault();
            void toggleFullscreen();
        } else if (event.code === 'KeyU' && (state() === 'playing' || state() === 'paused') && !event.repeat &&
            !event.ctrlKey && !event.metaKey && !event.altKey) {
            actions.toggleUpgrade();
        } else if (event.key === 'Escape') {
            if (state() === 'playing') pauseFromControls();
            else if (state() === 'quick') pauseQuickMenu();
            else if (state() === 'away') play();
            else closePanel();
        } else if ((state() === 'playing' || state() === 'paused') && /^Digit[1-3]$/.test(event.code)) {
            equip(weaponOrder[Number(event.code.slice(-1)) - 1]);
        } else if (event.code === 'Space' && state() === 'playing' && event.target === gameCanvas) {
            event.preventDefault();
            if (event.repeat) return;
            spaceHeld = true;
            requestShot();
        }
    }, { signal });
    window.addEventListener('keyup', event => {
        if (event.code === 'Space') spaceHeld = false;
    }, { signal });
    window.addEventListener('blur', () => pauseOnExit(true), { signal });

    return {
        get held() { return spaceHeld || firingPointer !== undefined; },
        consumeShot() {
            const pressed = shotRequested;
            shotRequested = false;
            return pressed;
        },
        reset() {
            window.clearTimeout(menuTimer);
            menuTimer = undefined;
            spaceHeld = false;
            firingPointer = undefined;
            shotRequested = false;
        },
    };
}
