export class Sounds {
    units: Map<string, HTMLAudioElement> = new Map();
    onPlay?: (name: string) => void;

    private muted = false;
    private volume = 0.3;

    configure(muted: boolean, volume: number) {
        this.muted = muted;
        this.volume = volume;
        for (const sound of this.units.values()) {
            sound.muted = muted;
            sound.volume = volume;
        }
    }

    load(name: string, src: string) {
        const sound = new Audio(src);

        this.units.set(name, sound);
        sound.muted = this.muted;
        sound.volume = this.volume;
    }

    dispose() {
        this.onPlay = undefined;
        for (const sound of this.units.values()) {
            sound.pause();
            sound.removeAttribute('src');
            sound.load();
        }
        this.units.clear();
    }

    play(name: string) {
        const sound = this.units.get(name);
        if (!sound) return;
        this.onPlay?.(name);
        if (this.muted) return;

        sound.currentTime = 0;
        void sound.play().catch(() => {});
    }
}
