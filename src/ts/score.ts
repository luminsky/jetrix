import { scoreEl } from '../main';

export class Score {
    #count = 0;

    get count() {
        return this.#count;
    }

    up(amount: number) {
        this.#count += amount;
        scoreEl.textContent = String(this.#count);
    }

    set(count: number) {
        if (this.#count === count) return;
        this.#count = count;
        scoreEl.textContent = String(count);
    }

    clear() {
        this.set(0);
    }
}
