export interface Result {
    name: string;
    score: number;
    completedAt?: number;
    wave?: number;
}

const storageKey = 'jetrix.leaderboard.v1';
const dateFormat = new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

function isResult(value: unknown): value is Result {
    if (!value || typeof value !== 'object') return false;
    const { name, score } = value as Partial<Result>;
    return typeof name === 'string' && name.trim().length > 0 && name.length <= 24 &&
        typeof score === 'number' && Number.isSafeInteger(score) && score >= 0;
}

export class Leaderboard {
    private results: Result[] = [];

    constructor() {
        try {
            const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
            if (Array.isArray(saved)) this.results = saved.filter(isResult);
            this.rank();
        } catch {
            // Storage can be unavailable or contain invalid data.
        }
    }

    record(name: string, score: number) {
        this.results.push({ name, score, completedAt: Date.now() });
        this.rank();
        try {
            localStorage.setItem(storageKey, JSON.stringify(this.results));
        } catch {
            // Keep the scores in memory for the current page.
        }
    }

    private rank() {
        this.results = this.results.sort((a, b) => b.score - a.score).slice(0, 10);
    }

    async fetchGlobal(mode: 'solo' | 'coop') {
        const response = await fetch('/api/leaderboard?mode=' + mode);
        if (!response.ok) throw new Error('Leaderboard request failed');
        const { results } = await response.json();
        if (!Array.isArray(results)) throw new Error('Invalid leaderboard response');
        return results.filter((value: Result) => typeof value?.name === 'string' && value.name.length <= 51 &&
            Number.isSafeInteger(value.score) && value.score >= 0) as Result[];
    }

    async publish(name: string, score: number, wave: number) {
        const response = await fetch('/api/leaderboard', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: crypto.randomUUID(), name, score, wave }),
        });
        if (!response.ok) throw new Error('Result submission failed');
    }

    render(list: HTMLOListElement, empty: HTMLElement, results = this.results) {
        list.textContent = '';
        empty.hidden = results.length > 0;
        for (const result of results) {
            const item = document.createElement('li');
            const name = document.createElement('span');
            const score = document.createElement('strong');
            name.textContent = result.name;
            score.textContent = String(result.score);
            if (Number.isSafeInteger(result.wave)) score.title = 'Wave ' + result.wave;
            const row = document.createElement('div');
            row.className = 'record-row';
            row.append(name, score);
            const completedAt = result.completedAt;
            const date = typeof completedAt === 'number' ? new Date(completedAt) : undefined;
            if (date && Number.isFinite(date.getTime())) {
                const timestamp = document.createElement('time');
                timestamp.dateTime = date.toISOString();
                timestamp.textContent = dateFormat.format(date);
                row.append(timestamp);
            } else {
                const unavailable = document.createElement('span');
                unavailable.className = 'record-date';
                unavailable.textContent = '—';
                unavailable.setAttribute('aria-label', 'Date unavailable');
                row.append(unavailable);
            }
            item.append(row);
            list.append(item);
        }
    }
}
