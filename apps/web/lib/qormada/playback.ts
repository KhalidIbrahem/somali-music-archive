/**
 * Playback that keeps the player's strokes. The simple sheet writes a note
 * that was plucked again and again as one long note; played back like that it
 * no longer sounds like the performance. Here every written note is struck
 * again wherever the recording has a pluck inside it, so the sheet stays plain
 * and the playback keeps the repeated plucks. Output is a small MIDI file.
 */

import type { PitchFrame } from '@/lib/daw/pitch';
import { onePerPluck, type NeuralNote } from './neural';
import type { QuantizedScore } from './quantize';

/** Plucks closer together than this are one stroke. */
const MIN_PLUCK_GAP_SEC = 0.09;
/** A re-pluck must come at least this long after the note began, and before it ends. */
const REPLUCK_GUARD_SEC = 0.1;
/** Level rise that counts as a new stroke (0.94 of such rises on a real oud take are attacks). */
const LEVEL_RISE_DB = 5;
const TICKS_PER_QUARTER = 480;
/** General MIDI program 25, nylon-string guitar: the nearest plucked voice to an oud. */
const PLUCKED_PROGRAM = 24;

/** A re-pluck: when, and (when the note detector saw it) which note. */
export interface Pluck {
  t: number;
  /** Sounding pitch, or null when only the level shows the stroke. */
  midi: number | null;
}

/**
 * Strokes seen in the level alone: the sound rises by `riseDb` over the
 * quietest of the last `lookback` frames, as a string does when it is struck
 * again while still ringing.
 */
export function levelPlucks(frames: readonly PitchFrame[], riseDb = 6, lookback = 5): Pluck[] {
  const out: Pluck[] = [];
  for (let k = lookback; k < frames.length; k++) {
    let quietest = Infinity;
    for (let b = k - lookback; b < k; b++) quietest = Math.min(quietest, frames[b]!.db);
    const last = out[out.length - 1];
    if (
      frames[k]!.db - quietest >= riseDb &&
      (!last || frames[k]!.t - last.t >= MIN_PLUCK_GAP_SEC)
    ) {
      out.push({ t: frames[k]!.t, midi: null });
    }
  }
  return out;
}

export interface Stroke {
  /** Position and length in grid units from the start of the score. */
  start: number;
  units: number;
  /** Written pitch, as on the sheet. */
  midi: number;
}

/**
 * The sheet's notes, each struck again at the plucks that fall inside it. A
 * pluck that names a note counts only for a written note of that name (any
 * octave); `soundingShift` takes a written pitch to its sounding pitch.
 */
export function strokes(
  score: QuantizedScore,
  plucks: readonly Pluck[],
  bpm: number,
  soundingShift = 0,
): Stroke[] {
  const unitsPerSec = (bpm * score.unitsPerBeat) / 60;
  const notes: Array<Stroke & { playedSec?: number; endSec?: number }> = [];
  let at = 0;
  let open: (typeof notes)[number] | null = null;
  for (const event of score.measures.flat()) {
    if (event.midi !== null) {
      if (event.tieStop && open) open.units += event.units;
      else {
        open = {
          start: at,
          units: event.units,
          midi: event.midi,
          ...(event.playedSec !== undefined ? { playedSec: event.playedSec } : {}),
          ...(event.endSec !== undefined ? { endSec: event.endSec } : {}),
        };
        notes.push(open);
      }
      if (!event.tieStart) open = null;
    } else open = null;
    at += event.units;
  }
  const sorted = [...plucks].sort((a, b) => a.t - b.t);
  const out: Stroke[] = [];
  let k = 0;
  for (const n of notes) {
    const cuts = [0];
    if (n.playedSec !== undefined && n.endSec !== undefined) {
      while (k < sorted.length && sorted[k]!.t < n.playedSec + REPLUCK_GUARD_SEC) k++;
      for (let j = k; j < sorted.length && sorted[j]!.t < n.endSec - REPLUCK_GUARD_SEC / 2; j++) {
        const p = sorted[j]!;
        if (p.midi !== null && (((p.midi - n.midi - soundingShift) % 12) + 12) % 12 !== 0) continue;
        const u = (p.t - n.playedSec) * unitsPerSec;
        // Leave each stroke at least half a grid unit, inside the written length.
        if (u - cuts[cuts.length - 1]! >= 0.5 && n.units - u >= 0.5) cuts.push(u);
      }
    }
    cuts.forEach((c, i) => {
      out.push({ start: n.start + c, units: (cuts[i + 1] ?? n.units) - c, midi: n.midi });
    });
  }
  return out;
}

function varLen(n: number): number[] {
  const bytes = [n & 0x7f];
  for (let v = n >> 7; v > 0; v >>= 7) bytes.unshift((v & 0x7f) | 0x80);
  return bytes;
}

/**
 * A one-track MIDI file of the strokes. `soundingShift` is added to each
 * written pitch (the sheet may be written in another key and octave).
 */
export function strokesToMidi(
  list: readonly Stroke[],
  opts: { bpm: number; unitsPerBeat: number; soundingShift: number },
): Uint8Array {
  const tick = (units: number): number =>
    Math.round((units * TICKS_PER_QUARTER) / opts.unitsPerBeat);
  const events: Array<{ t: number; on: boolean; midi: number }> = [];
  for (const s of list) {
    const midi = Math.max(0, Math.min(127, Math.round(s.midi + opts.soundingShift)));
    const t0 = tick(s.start);
    const t1 = Math.max(t0 + 1, tick(s.start + s.units));
    events.push({ t: t0, on: true, midi }, { t: t1, on: false, midi });
  }
  events.sort((a, b) => a.t - b.t || Number(a.on) - Number(b.on));
  const usPerQuarter = Math.round(60_000_000 / opts.bpm);
  const track: number[] = [
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff,
    0x00,
    0xc0,
    PLUCKED_PROGRAM,
  ];
  let now = 0;
  for (const e of events) {
    track.push(...varLen(e.t - now), e.on ? 0x90 : 0x80, e.midi, e.on ? 96 : 0);
    now = e.t;
  }
  track.push(0x00, 0xff, 0x2f, 0x00);
  const header = [
    0x4d,
    0x54,
    0x68,
    0x64,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    (TICKS_PER_QUARTER >> 8) & 0xff,
    TICKS_PER_QUARTER & 0xff,
    0x4d,
    0x54,
    0x72,
    0x6b,
    (track.length >>> 24) & 0xff,
    (track.length >> 16) & 0xff,
    (track.length >> 8) & 0xff,
    track.length & 0xff,
  ];
  return Uint8Array.from([...header, ...track]);
}

/** Every stroke the recording shows: the note detector's plucks, and rises in level. */
export function recordingPlucks(
  frames: readonly PitchFrame[],
  neural: readonly NeuralNote[] | null,
): Pluck[] {
  const named = neural ? onePerPluck(neural).map((n) => ({ t: n.start, midi: n.midi })) : [];
  return [...named, ...levelPlucks(frames, LEVEL_RISE_DB)].sort((a, b) => a.t - b.t);
}

/** The sheet as a MIDI file at sounding pitch, with the recording's repeated plucks kept. */
export function playbackMidi(
  sheet: {
    score: QuantizedScore;
    bpm: number;
    writtenShift: number;
    writtenOctaves: number;
  },
  plucks: readonly Pluck[],
): Uint8Array {
  const soundingShift = -(sheet.writtenShift + 12 * sheet.writtenOctaves);
  return strokesToMidi(strokes(sheet.score, plucks, sheet.bpm, soundingShift), {
    bpm: sheet.bpm,
    unitsPerBeat: sheet.score.unitsPerBeat,
    soundingShift,
  });
}
