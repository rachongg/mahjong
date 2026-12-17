/**
 * Sound effects, made in the browser with the Web Audio API (no audio files to load).
 *
 *   place   a tile landing in the discard pile: a smooth, muted, "creamy" keyboard-ASMR sound
 *   chow    a rising three-note chime
 *   pung    a bright two-note pop
 *   kong    a low gong
 *
 * Browsers only allow sound after the player has touched the page, so the audio starts on the
 * first tap or key press. Sound can be turned off with the speaker button; that's remembered.
 */
import { storage } from "./storage.js";

export const SOUND_KEY = "mahjong-sound";

let ctx = null;
let out = null;
let noise = null;
let enabled = storage.get(SOUND_KEY) !== "off";

export const soundOn = () => enabled;

export function setSound(on) {
  enabled = on;
  storage.set(SOUND_KEY, on ? "on" : "off");
}

/** Create (or wake) the audio context. Call from a user gesture. */
export function unlockAudio() {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.8;
    out.connect(ctx.destination);
    // One second of white noise, reused for every clack.
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
}

/** A sharp envelope on `param`: up to `peak` at `t`, then down over `decay` seconds. */
function hit(param, t, peak, decay) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + 0.004);
  param.exponentialRampToValueAtTime(0.0001, t + decay);
}

/**
 * A tile set down on felt: a soft, light "tok". A short, rounded thud (a sine that drops in
 * pitch as it lands), a bouncy little "boop" from the tile itself that dips in pitch like a
 * bubble, and just a breath of low-passed noise for the felt. Nothing is sharp or bright.
 * `tone` raises the whole sound (1 is a normal tile; Chow's three rise from there).
 */
function clack(t, { tone = 1, loud = 0.5 } = {}) {
  const vary = 0.97 + Math.random() * 0.06; // no two tiles quite alike

  // The thud: the tile meeting the table, light rather than heavy.
  const thud = ctx.createOscillator();
  thud.type = "sine";
  const low = 190 * tone * vary;
  thud.frequency.setValueAtTime(low * 2, t);
  thud.frequency.exponentialRampToValueAtTime(low, t + 0.025);
  const tg = ctx.createGain();
  hit(tg.gain, t, loud * 0.75, 0.085);
  thud.connect(tg).connect(out);
  thud.start(t);
  thud.stop(t + 0.11);

  // The boop: the tile's own ring, a round sine that slides down a little, like a bubble.
  const boop = ctx.createOscillator();
  boop.type = "sine";
  const high = 880 * tone * vary;
  boop.frequency.setValueAtTime(high * 1.18, t);
  boop.frequency.exponentialRampToValueAtTime(high, t + 0.03);
  const bg = ctx.createGain();
  hit(bg.gain, t, loud * 0.38, 0.07);
  boop.connect(bg).connect(out);
  boop.start(t);
  boop.stop(t + 0.1);

  // The felt: a breath of soft noise, filtered low so it never sounds like a hard surface.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 1800 * tone;
  soft.Q.value = 0.6;
  const ng = ctx.createGain();
  hit(ng.gain, t, loud * 0.16, 0.03);
  src.connect(soft).connect(ng).connect(out);
  src.start(t, Math.random() * 0.5, 0.05);
}

/**
 * A tile set down, like a "thocky" mechanical keyboard key in ASMR videos: a crisp but soft tick
 * on top, a deep rounded thock from the body (noise through a resonant filter, so it sounds like
 * a real object, not a beep), a low weight underneath, and the quick little clack of it
 * bottoming out. Short and dense, with almost no ring.
 */
function thock(t, loud = 0.45) {
  const vary = 0.94 + Math.random() * 0.12; // every key press is a little different
  const burst = (when, { freq, q, level, decay, type = "bandpass" }) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq * vary;
    f.Q.value = q;
    const g = ctx.createGain();
    hit(g.gain, when, level, decay);
    src.connect(f).connect(g).connect(out);
    src.start(when, Math.random() * 0.5, decay + 0.03);
  };

  burst(t, { freq: 3600, q: 1.1, level: loud * 0.22, decay: 0.009 }); // the tick
  burst(t, { freq: 430, q: 3.2, level: loud * 1.3, decay: 0.05 }); // the thock
  burst(t + 0.006, { freq: 1500, q: 2, level: loud * 0.3, decay: 0.022 }); // bottoming out

  // The weight underneath.
  const low = ctx.createOscillator();
  low.type = "sine";
  low.frequency.setValueAtTime(190 * vary, t);
  low.frequency.exponentialRampToValueAtTime(110 * vary, t + 0.03);
  const lg = ctx.createGain();
  hit(lg.gain, t, loud * 0.45, 0.055);
  low.connect(lg).connect(out);
  low.start(t);
  low.stop(t + 0.08);
}

/**
 * A tile set down like a "marbly", "poppy" key in viral keyboard ASMR: short, crisp and
 * higher-pitched, like two marbles clicking, with almost no low thud. A resonant pop of filtered
 * noise (it sounds like a hard object rather than a beep), a faint glassy ring that's gone at
 * once, a tiny bright tick at the very start, and just a touch of body underneath.
 */
function pop(t, loud = 0.42) {
  const vary = 0.95 + Math.random() * 0.1; // every key press is a little different
  const burst = (when, { freq, q, level, decay, type = "bandpass" }) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq * vary;
    f.Q.value = q;
    const g = ctx.createGain();
    hit(g.gain, when, level, decay);
    src.connect(f).connect(g).connect(out);
    src.start(when, Math.random() * 0.5, decay + 0.03);
  };
  const ring = (when, freq, level, decay) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * vary * 1.06, when);
    osc.frequency.exponentialRampToValueAtTime(freq * vary, when + 0.012);
    const g = ctx.createGain();
    hit(g.gain, when, level, decay);
    osc.connect(g).connect(out);
    osc.start(when);
    osc.stop(when + decay + 0.02);
  };

  burst(t, { freq: 7000, q: 0.7, level: loud * 0.12, decay: 0.004, type: "highpass" }); // tick
  burst(t, { freq: 2300, q: 5, level: loud * 1.6, decay: 0.03 }); // the pop
  ring(t, 2650, loud * 0.12, 0.028); // marble ring
  burst(t, { freq: 900, q: 2, level: loud * 0.45, decay: 0.022 }); // a little body
  ring(t, 340, loud * 0.16, 0.022); // just a touch of weight
}

/**
 * A tile set down like a "creamy" keyboard in ASMR videos: smooth and muted, low-to-mid pitched,
 * with no sharp tick or click at the start. The attack is eased in a little (so it feels soft
 * rather than tactile), and everything is low-passed so there are no bright or metallic edges.
 */
function cream(t, loud = 0.5) {
  const vary = 0.95 + Math.random() * 0.1; // every key press is a little different
  const env = (g, when, peak, decay, attack = 0.007) => {
    g.setValueAtTime(0.0001, when);
    g.exponentialRampToValueAtTime(peak, when + attack);
    g.exponentialRampToValueAtTime(0.0001, when + decay);
  };

  // The cream: soft noise with a gentle resonance in the low mids, its highs rolled off.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 620 * vary;
  band.Q.value = 1.8;
  const smooth = ctx.createBiquadFilter();
  smooth.type = "lowpass";
  smooth.frequency.value = 1100;
  smooth.Q.value = 0.5;
  const ng = ctx.createGain();
  env(ng.gain, t, loud * 1.5, 0.065, 0.009);
  src.connect(band).connect(smooth).connect(ng).connect(out);
  src.start(t, Math.random() * 0.5, 0.08);

  // A rounded, muted tone underneath, so it feels full but never like a thud.
  const tone = ctx.createOscillator();
  tone.type = "sine";
  tone.frequency.setValueAtTime(470 * vary, t);
  tone.frequency.exponentialRampToValueAtTime(390 * vary, t + 0.045);
  const tg = ctx.createGain();
  env(tg.gain, t, loud * 0.2, 0.06, 0.008);
  tone.connect(tg).connect(out);
  tone.start(t);
  tone.stop(t + 0.08);
}

/** A soft sine note, for chimes. */
function note(t, freq, { loud = 0.12, decay = 0.35, type = "sine" } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = ctx.createGain();
  hit(g.gain, t, loud, decay);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

/** A low gong: a few inharmonic partials that ring and fade, with a slow shimmer. */
function gong(t) {
  for (const [ratio, loud, decay] of [
    [1, 0.22, 1.6],
    [1.48, 0.1, 1.1],
    [2.11, 0.07, 0.8],
    [2.76, 0.04, 0.6],
  ]) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(130 * ratio * 1.02, t);
    osc.frequency.exponentialRampToValueAtTime(130 * ratio, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }
}

const SOUNDS = {
  place(t) {
    cream(t);
  },
  // Earlier discard sounds, kept to switch back to.
  pop(t) {
    pop(t);
  },
  thock(t) {
    thock(t);
  },
  tok(t) {
    clack(t, { loud: 0.45 });
  },
  chow(t) {
    [523.25, 659.25, 783.99].forEach((f, k) => note(t + k * 0.07, f)); // C E G, rising
  },
  pung(t) {
    note(t, 659.25, { loud: 0.12, decay: 0.3 }); // E
    note(t, 987.77, { loud: 0.09, decay: 0.3 }); // B
  },
  kong(t) {
    gong(t);
  },
};

/**
 * Play a sound by name, `delay` seconds from now. Does nothing before the first tap, or when
 * sound is off.
 * @param {keyof SOUNDS} name
 */
export function play(name, delay = 0) {
  if (!enabled || !ctx || ctx.state !== "running") return;
  SOUNDS[name]?.(ctx.currentTime + delay);
}

/* ---------- which sounds a redraw of the table calls for ---------- */

const CLAIM_SOUNDS = { "Chow!": "chow", "Pung!": "pung", "Kong!": "kong" };
let lastCallout = "";
let lastAge = 0;

/**
 * Compare the table with the last one drawn and play what happened since: a Chow, Pung or Kong
 * called. (Lifting a tile in your hand makes no sound.) (The discard's clack is played by the throw animation,
 * timed to when the tile lands.)
 */
export function soundsFor(state) {
  // A new call: a different bubble, or the same one again (its age starts over).
  const c = state.callout;
  const key = c ? `${c.seat}:${c.text}` : "";
  const fresh = key && (key !== lastCallout || c.age < lastAge);
  if (fresh && CLAIM_SOUNDS[c.text]) play(CLAIM_SOUNDS[c.text]);
  lastCallout = key;
  lastAge = c ? c.age : 0;
}
