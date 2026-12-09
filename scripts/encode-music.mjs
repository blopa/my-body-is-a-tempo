// One-off, local-only: turns tracks of the Tricks & Traps "Free Rhythm Game Music Pack 2" (CC0) into the
// short bar-aligned loops the resume game plays. Needs ffmpeg.
//
//   node scripts/encode-music.mjs <folder with the pack WAVs>
//
// For each track in TRACKS it measures where the first beat falls (the onset energy folded at the beat
// period), cuts `bars` bars starting on that beat, and encodes an MP3 into content/assets/music.
// It prints the numbers to start content/tracks.json from. The detector reads the low end, where a
// kick's body peaks tens of milliseconds after its click, and a syncopated kick can fool it: so the cut does not
// always start on a beat, and `phaseHint` in tracks.json is the real first beat of the MP3, checked against the
// hi-hats. `detectedPhase` is what the game's own detector reads on the MP3 (see README, "Adding music").
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { measurePhase } from "../lib/phase.ts";

// The bpm is the tempo the beat grid is cut on. Drama's hi-hats tick at 86.67, two thirds of the 130 it was first read
// as (the same 88.6 s: 32 bars instead of 48). Extended is cut at its real 120: it goes "DUM DUM, rest" every two beats,
// which the game plays with a groove in tracks.json, not with another tempo.
const TRACKS = [
  { id: "extended", file: "5_extended.wav", bpm: 120, bars: 48 },
  { id: "toe", file: "7_t.o.e.wav", bpm: 120, bars: 48 },
  { id: "drama", file: "2_drama.wav", bpm: 86.6667, bars: 32 },
];
const BEATS_PER_BAR = 4;
const SAMPLE_RATE = 4000;

const source = process.argv[2];
if (!source) {
  console.error("usage: node scripts/encode-music.mjs <folder with the pack WAVs>");
  process.exit(1);
}
const outDir = path.join(process.cwd(), "content", "assets", "music");
mkdirSync(outDir, { recursive: true });

for (const track of TRACKS) {
  const input = path.join(source, track.file);
  // Mono, low-passed to the kick drum, at a low rate: all the phase measurement needs.
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", input, "-ac", "1", "-af", "lowpass=f=150", "-ar", String(SAMPLE_RATE), "-f", "f32le", "-"], {
    maxBuffer: 1 << 28,
  });
  const pcm = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  const phase = measurePhase(pcm, SAMPLE_RATE, track.bpm);
  const seconds = (track.bars * BEATS_PER_BAR * 60) / track.bpm;
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-ss", phase.toFixed(4), "-t", seconds.toFixed(4), "-i", input,
    "-c:a", "libmp3lame", "-b:a", "160k", path.join(outDir, `${track.id}.mp3`),
  ]);
  console.log(JSON.stringify({ id: track.id, bpm: track.bpm, cutFromSeconds: +phase.toFixed(4), loopSeconds: +seconds.toFixed(4), bars: track.bars }));
}
