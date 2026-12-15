/**
 * Random numbers for shuffling, from the browser's (or Node's) cryptographic generator rather
 * than Math.random. Math.random is fine for looks, but its next values can in principle be worked
 * out from enough past ones; with online play, the server's shuffle has to be unpredictable.
 */
const words = new Uint32Array(2);

/** A random number in [0, 1), with 53 random bits (the full precision of a JS number). */
export function secureRandom() {
  globalThis.crypto.getRandomValues(words);
  // 21 bits from the first word and 32 from the second.
  return ((words[0] >>> 11) * 2 ** 32 + words[1]) / 2 ** 53;
}
