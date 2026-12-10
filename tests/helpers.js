/**
 * Parse compact hand notation into tile types, e.g. "123m 456p 789s 11z".
 * m = characters, p = coins, s = bamboo, z = honors (1–4 winds E S W N, 5–7 dragons red green white).
 */
const SUIT_BASE = { m: 0, p: 9, s: 18, z: 27 };

export function parse(notation) {
  const tiles = [];
  for (const [, digits, suit] of notation.replace(/\s+/g, "").matchAll(/(\d+)([mpsz])/g)) {
    for (const d of digits) tiles.push(SUIT_BASE[suit] + Number(d) - 1);
  }
  return tiles;
}

/** Seeded PRNG (mulberry32) for reproducible shuffles. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A manual timer queue: nothing runs until the test flushes it. */
export function fakeScheduler() {
  const queue = [];
  return {
    schedule: (fn, ms) => queue.push({ fn, ms }),
    runNext() {
      const job = queue.shift();
      if (job) job.fn();
      return Boolean(job);
    },
    get size() {
      return queue.length;
    },
  };
}
