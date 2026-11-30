/**
 * A second note detector for the simple sheet style: Basic Pitch (Spotify,
 * Apache-2.0; Bittner et al., ICASSP 2022), a small neural network that hears
 * several notes at once. On a plucked instrument the previous string keeps
 * ringing under the next note, and a one-pitch-at-a-time tracker drops short
 * notes there; this one keeps them. Runs in the browser (TensorFlow.js), the
 * model is served from /models/basic-pitch, nothing is uploaded.
 *
 * `melodyFromNeural` then reduces its notes to one melody line: octave doubles
 * of one pluck become one note, the octave line is kept continuous, and a note
 * plucked again within `REPLUCK_SEC` is written once. The scale, the tuning
 * offset and each note's cents still come from the pitch analysis
 * (lib/daw/pitch.ts). Measured in docs/eval/QORMADA_SHEET.md.
 */

import { hzToCents, type PitchAnalysis } from '@/lib/daw/pitch';
import { smoothOctaves } from './melody';
import type { TimedNote } from './quantize';

export interface NeuralNote {
  start: number;
  end: number;
  midi: number;
  /** Model activation, 0–1. */
  amp: number;
}

export const NEURAL_RATE = 22050;
export const NEURAL_MODEL_URL = '/models/basic-pitch/model.json';
/** Notes that start closer together than this are one pluck. */
const SAME_PLUCK_SEC = 0.07;
/** The same note name again within this time is a re-pluck, written as one note. */
export const REPLUCK_SEC = 0.4;
/** The last note may be lengthened up to this, over gaps in the pitch track up to LAST_NOTE_GAP_SEC. */
const LAST_NOTE_MAX_SEC = 4;
const LAST_NOTE_GAP_SEC = 0.15;
/** A steady pitch the network left unwritten becomes a note when it lasts this long. */
const FILL_MIN_SEC = 0.2;
/**
 * Before the first written note a shorter steady pitch is enough: a recording
 * often starts on the opening note, too late for the network to see its attack.
 */
const LEAD_IN_MIN_SEC = 0.12;
/** Frames quieter than this below the loudest frame are not used to add or lengthen notes. */
const FILL_FLOOR_DB = 30;

interface TrackFrame {
  t: number;
  /** Nearest semitone on the recording's own tuning, or null when unvoiced or too quiet. */
  midi: number | null;
}

function trackFrames(analysis: PitchAnalysis): TrackFrame[] {
  let peak = -Infinity;
  for (const f of analysis.frames) if (f.hz !== null && f.db > peak) peak = f.db;
  return analysis.frames.map((f) => ({
    t: f.t,
    midi:
      f.hz === null || f.db < peak - FILL_FLOOR_DB
        ? null
        : Math.round((hzToCents(f.hz) - analysis.offsetCents) / 100 + 69),
  }));
}

/**
 * The network writes a pluck and lets go early: a low note held with repeated
 * strokes comes out as a fragment or not at all, while the pitch track hears it
 * the whole time. Each note is therefore held for as long as the track still
 * hears its name (never past the next note), and a steady scale pitch of
 * `FILL_MIN_SEC` or more in a stretch with no note becomes a note.
 */
export function fillFromPitchTrack(
  notes: readonly NeuralNote[],
  analysis: PitchAnalysis,
): NeuralNote[] {
  const frames = trackFrames(analysis);
  const fit = analysis.fit;
  const scale = fit ? new Set(fit.degrees.map((d) => (fit.tonic + d) % 12)) : null;
  const pc = (m: number): number => ((m % 12) + 12) % 12;
  const held = notes.map((n) => ({ ...n }));
  let i = 0;
  held.forEach((n, k) => {
    const limit = held[k + 1]?.start ?? Infinity;
    while (i < frames.length && frames[i]!.t <= n.end) i++;
    let end = n.end;
    for (let j = i; j < frames.length; j++) {
      const f = frames[j]!;
      if (f.t >= limit || f.t - end > LAST_NOTE_GAP_SEC) break;
      if (f.midi !== null && pc(f.midi) === pc(n.midi)) end = f.t;
    }
    n.end = Math.min(end, limit);
  });
  // Steady runs of the pitch track that fall where no note is written.
  const added: NeuralNote[] = [];
  let k = 0;
  let run: { start: number; end: number; midi: number } | null = null;
  const opening = held[0]?.start ?? 0;
  const close = (): void => {
    const needed = run && run.end < opening ? LEAD_IN_MIN_SEC : FILL_MIN_SEC;
    if (run && run.end - run.start >= needed && (!scale || scale.has(pc(run.midi)))) {
      added.push({ start: run.start, end: run.end, midi: run.midi, amp: 0.3 });
    }
    run = null;
  };
  for (const f of frames) {
    while (k < held.length && held[k]!.end < f.t) k++;
    const covered = k < held.length && held[k]!.start <= f.t;
    if (covered || f.midi === null) {
      if (covered || (run && f.t - run.end > LAST_NOTE_GAP_SEC)) close();
      continue;
    }
    if (run && run.midi === f.midi) run.end = f.t;
    else {
      close();
      run = { start: f.t, end: f.t, midi: f.midi };
    }
  }
  close();
  return [...held, ...added].sort((a, b) => a.start - b.start);
}
const ONSET_THRESHOLD = 0.6;
const FRAME_THRESHOLD = 0.4;
/** 9 model frames of 256 samples at 22.05 kHz, about 100 ms. */
const MIN_NOTE_FRAMES = 9;

/** The chosen span of a recording as one channel at its own sample rate. */
export function monoSpan(
  channels: readonly Float32Array[],
  sampleRate: number,
  startSec: number,
  endSec: number,
): Float32Array {
  const a = Math.max(0, Math.floor(startSec * sampleRate));
  const b = Math.min(channels[0]?.length ?? 0, Math.ceil(endSec * sampleRate));
  const out = new Float32Array(Math.max(0, b - a));
  for (const ch of channels) for (let i = a; i < b; i++) out[i - a]! += ch[i]! / channels.length;
  return out;
}

/** Mono samples at any rate to 22.05 kHz (linear interpolation after a short average when going down). */
export function toNeuralRate(samples: Float32Array, rate: number): Float32Array {
  if (rate === NEURAL_RATE) return samples;
  const step = rate / NEURAL_RATE;
  const out = new Float32Array(Math.floor(samples.length / step));
  const half = Math.max(0, Math.floor(step / 2));
  for (let i = 0; i < out.length; i++) {
    const x = i * step;
    const k = Math.floor(x);
    let a = 0;
    let n = 0;
    for (let j = k - half; j <= k + half + 1; j++) {
      if (j < 0 || j >= samples.length) continue;
      const w = 1 - Math.min(1, Math.abs(j - x) / (half + 1));
      a += samples[j]! * w;
      n += w;
    }
    out[i] = n > 0 ? a / n : 0;
  }
  return out;
}

/** Runs the network. `model` is a URL, or a loaded graph model (tests, Node). */
export async function detectNotes(
  samples22k: Float32Array,
  model: unknown = NEURAL_MODEL_URL,
  onProgress?: (fraction: number) => void,
): Promise<NeuralNote[]> {
  const { BasicPitch, outputToNotesPoly, noteFramesToTime } = await import('@spotify/basic-pitch');
  const net = new BasicPitch(model as ConstructorParameters<typeof BasicPitch>[0]);
  const frames: number[][] = [];
  const onsets: number[][] = [];
  await net.evaluateModel(
    samples22k,
    (f, o) => {
      frames.push(...f);
      onsets.push(...o);
    },
    (p) => onProgress?.(p),
  );
  return noteFramesToTime(
    outputToNotesPoly(frames, onsets, ONSET_THRESHOLD, FRAME_THRESHOLD, MIN_NOTE_FRAMES),
  )
    .map((n) => ({
      start: n.startTimeSeconds,
      end: n.startTimeSeconds + n.durationSeconds,
      midi: n.pitchMidi,
      amp: n.amplitude,
    }))
    .sort((a, b) => a.start - b.start || a.midi - b.midi);
}

/** One note per pluck: octave doubles joined (the lower kept), otherwise the stronger note. */
export function onePerPluck(notes: readonly NeuralNote[]): NeuralNote[] {
  const out: NeuralNote[] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && n.start - last.start < SAME_PLUCK_SEC) {
      if ((n.midi - last.midi) % 12 === 0) {
        last.end = Math.max(last.end, n.end);
        last.amp = Math.max(last.amp, n.amp);
        last.midi = Math.min(last.midi, n.midi);
      } else if (n.amp > last.amp) {
        out[out.length - 1] = { ...n };
      }
    } else {
      out.push({ ...n });
    }
  }
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** The melody line a sheet is written from. Empty when the network found too little. */
export function melodyFromNeural(
  neural: readonly NeuralNote[],
  analysis: PitchAnalysis,
  repluckSec = REPLUCK_SEC,
): TimedNote[] {
  const line = smoothOctaves(fillFromPitchTrack(onePerPluck(neural), analysis)).notes;
  const joined: NeuralNote[] = [];
  for (const n of line) {
    const last = joined[joined.length - 1];
    if (last && last.midi === n.midi && n.start - last.start <= repluckSec) {
      last.end = Math.max(last.end, n.end);
      last.amp = Math.max(last.amp, n.amp);
    } else {
      joined.push({ ...n });
    }
  }
  // The network ends a note when its activation fades, well before the string does. Inside the
  // melody the next note sets the length; the last note has none, so it lasts as long as the
  // pitch track still hears that note name (up to LAST_NOTE_MAX_SEC).
  const final = joined[joined.length - 1];
  if (final) {
    let end = final.end;
    for (const f of analysis.frames) {
      if (f.t <= end) continue;
      if (f.t - end > LAST_NOTE_GAP_SEC || f.t - final.start > LAST_NOTE_MAX_SEC) break;
      if (f.hz === null) continue;
      const pc = Math.round((hzToCents(f.hz) - analysis.offsetCents) / 100 + 69);
      if ((((pc - final.midi) % 12) + 12) % 12 === 0) end = f.t;
    }
    final.end = end;
  }
  const fit = analysis.fit;
  const scale = fit ? new Set(fit.degrees.map((d) => (fit.tonic + d) % 12)) : null;
  return joined.map((n) => {
    // Cents from the measured pitch track, any octave, when it agrees on the note name.
    const devs: number[] = [];
    for (const f of analysis.frames) {
      if (f.t < n.start || f.t > n.end || f.hz === null) continue;
      const c = hzToCents(f.hz) + 6900 - analysis.offsetCents - n.midi * 100;
      const folded = ((((c + 600) % 1200) + 1200) % 1200) - 600;
      if (Math.abs(folded) <= 50) devs.push(folded);
    }
    return {
      start: n.start,
      end: n.end,
      midi: n.midi,
      deviationCents: devs.length > 0 ? Math.round(median(devs)) : 0,
      offScale: scale ? !scale.has(((n.midi % 12) + 12) % 12) : false,
      confidence: n.amp,
    };
  });
}
