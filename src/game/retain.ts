export function retain<T>(items: T[], keep: (item: T) => boolean) {
    let alive = 0;
    for (const item of items) if (keep(item)) items[alive++] = item;
    items.length = alive;
}
