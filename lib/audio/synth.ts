// Small sound effects made on the fly with Web Audio, no files: the metronome of the count-in, the ding of a perfect
// press (it climbs with the combo), the bonk of a miss, the whoosh of a dodge, the slam of a strike, the jingle of a
// new multiplier, the fall of a long combo lost and the steps down the stairs to the next floor. Made on the fly so they can be pitched and scheduled on the beat
// to the sample.

export type SynthName = "tick" | "go" | "perfect" | "good" | "miss" | "whoosh" | "warn" | "slam" | "levelup" | "lost" | "descend";
export const SYNTH_NAMES: readonly SynthName[] = ["tick", "go", "perfect", "good", "miss", "whoosh", "warn", "slam", "levelup", "lost", "descend"];

/** The fall of a lost combo starts this long after it is asked for, so it follows the bonk of the miss that lost it. */
export const LOST_DELAY = 0.1;

/** `pitch` is in semitones above the sound's base note. */
export type SynthOptions = { pitch?: number; gain?: number };

const semitones = (base: number, pitch = 0) => base * 2 ** (pitch / 12);

/** A second of white noise, made once per context. */
const noiseFor = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseFor.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseFor.set(ctx, buffer);
  }
  return buffer;
}

/** A gain that rises in 3 ms and falls exponentially over `length` seconds. */
function envelope(ctx: BaseAudioContext, out: AudioNode, when: number, peak: number, length: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
  gain.connect(out);
  return gain;
}

function tone(ctx: BaseAudioContext, out: AudioNode, when: number, type: OscillatorType, frequency: number, length: number, peak: number, slideTo?: number) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, when);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + length);
  osc.connect(envelope(ctx, out, when, peak, length));
  osc.start(when);
  osc.stop(when + length + 0.02);
}

function hiss(ctx: BaseAudioContext, out: AudioNode, when: number, length: number, peak: number, filter: BiquadFilterType, from: number, to: number) {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx);
  const band = ctx.createBiquadFilter();
  band.type = filter;
  band.frequency.setValueAtTime(from, when);
  band.frequency.exponentialRampToValueAtTime(to, when + length);
  source.connect(band).connect(envelope(ctx, out, when, peak, length));
  source.start(when);
  source.stop(when + length + 0.02);
}

/** Plays a synth sound into `out` at context time `when`. */
export function playSynth(ctx: BaseAudioContext, out: AudioNode, name: SynthName, when: number, options: SynthOptions = {}) {
  const level = options.gain ?? 1;
  const pitch = options.pitch ?? 0;
  switch (name) {
    case "tick":
      tone(ctx, out, when, "square", semitones(880, pitch), 0.05, 0.18 * level);
      break;
    case "go":
      tone(ctx, out, when, "square", 1320, 0.07, 0.2 * level);
      tone(ctx, out, when + 0.07, "square", 1760, 0.16, 0.18 * level);
      break;
    case "perfect": {
      // The ding's airy octave fades as it climbs with the combo, so the highest dings stay round over the music.
      const air = 1 - Math.min(1, Math.max(0, pitch) / 24) * 0.6;
      tone(ctx, out, when, "triangle", semitones(1047, pitch), 0.16, 0.32 * level);
      tone(ctx, out, when, "sine", semitones(2094, pitch), 0.09, 0.12 * level * air);
      break;
    }
    case "good":
      tone(ctx, out, when, "triangle", semitones(784, pitch), 0.09, 0.2 * level);
      break;
    case "miss":
      tone(ctx, out, when, "square", 196, 0.16, 0.16 * level, 98);
      hiss(ctx, out, when, 0.08, 0.08 * level, "lowpass", 900, 300);
      break;
    case "whoosh":
      hiss(ctx, out, when, 0.16, 0.22 * level, "bandpass", 700, 3200);
      break;
    case "warn":
      tone(ctx, out, when, "square", semitones(587, pitch), 0.06, 0.12 * level);
      break;
    case "slam":
      tone(ctx, out, when, "sine", 120, 0.24, 0.55 * level, 40);
      hiss(ctx, out, when, 0.2, 0.3 * level, "lowpass", 1800, 200);
      break;
    case "levelup":
      [0, 4, 7, 12].forEach((step, i) => tone(ctx, out, when + i * 0.06, "square", semitones(523, step + pitch), 0.1, 0.15 * level));
      break;
    case "lost":
      // The level-up jingle's other side: two notes falling a third, the second sliding off. Quiet; the miss was loud.
      tone(ctx, out, when + LOST_DELAY, "square", semitones(392, pitch), 0.08, 0.1 * level);
      tone(ctx, out, when + LOST_DELAY + 0.09, "square", semitones(330, pitch), 0.24, 0.1 * level, semitones(247, pitch));
      break;
    case "descend":
      // The level-up jingle walked down, a step at a time, onto its root: going down the stairs, which is good news.
      [12, 7, 4, 0].forEach((step, i) => tone(ctx, out, when + i * 0.08, "triangle", semitones(523, step + pitch), i === 3 ? 0.3 : 0.1, 0.22 * level));
      break;
  }
}
