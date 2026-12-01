export class Score {
    #count = 0;

    constructor(private changed: (count: number) => void) {}

    get count() {
        return this.#count;
    }

    up(amount: number) {
        this.set(this.#count + amount);
    }

    set(count: number) {
        if (this.#count === count) return;
        this.#count = count;
        this.changed(count);
    }

    clear() {
        this.set(0);
    }
}
