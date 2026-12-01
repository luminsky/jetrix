// Cosmetic randomness must never advance the combat or loot sequence.
let state = crypto.getRandomValues(new Uint32Array(1))[0] || 1;

export function effectRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
}
