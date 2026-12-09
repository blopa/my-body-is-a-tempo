// Where the beat grid of a track starts. The onset energy of the low end is folded at the beat period
// and the offset where most of it lands wins. Pure: it takes decoded samples, so it runs in the browser
// on the decoded buffer and in the encode script alike.

const HOP_SECONDS = 0.001;

/** Positive increases of the amplitude envelope, one value per millisecond. */
function onsetEnvelope(samples: ArrayLike<number>, sampleRate: number): { onsets: Float64Array; rate: number } {
  const hop = Math.max(1, Math.round(sampleRate * HOP_SECONDS));
  const frames = Math.floor(samples.length / hop);
  const onsets = new Float64Array(Math.max(0, frames - 1));
  let previous = 0;
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    for (let i = frame * hop; i < (frame + 1) * hop; i++) sum += Math.abs(samples[i]);
    if (frame > 0) onsets[frame - 1] = Math.max(0, sum - previous);
    previous = sum;
  }
  return { onsets, rate: sampleRate / hop };
}

/**
 * The time, in seconds and within one beat, of the first beat of the grid: add multiples of the beat
 * length to it to get every beat. `samples` is mono and should be low-passed to the kick drum.
 */
export function measurePhase(samples: ArrayLike<number>, sampleRate: number, bpm: number): number {
  if (bpm <= 0 || sampleRate <= 0) throw new Error("measurePhase needs a positive bpm and sample rate");
  const { onsets, rate } = onsetEnvelope(samples, sampleRate);
  const period = (60 / bpm) * rate;
  const candidates = Math.max(1, Math.floor(period));
  let best = 0;
  let bestScore = -1;
  for (let candidate = 0; candidate < candidates; candidate++) {
    let score = 0;
    for (let at = candidate; at < onsets.length; at += period) score += onsets[Math.round(at)] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best / rate;
}

/**
 * One mono signal of the low end of decoded audio: the channels averaged and run through a one-pole low-pass
 * (about the kick drum), which is what `measurePhase` folds. Returns a new array.
 */
export function lowEnd(channels: readonly ArrayLike<number>[], sampleRate: number, cutoffHz = 150): Float32Array {
  const length = Math.min(...channels.map((channel) => channel.length));
  const out = new Float32Array(length);
  const alpha = Math.min(1, (2 * Math.PI * cutoffHz) / sampleRate);
  let y = 0;
  for (let i = 0; i < length; i++) {
    let x = 0;
    for (const channel of channels) x += channel[i];
    y += alpha * (x / channels.length - y);
    out[i] = y;
  }
  return out;
}
