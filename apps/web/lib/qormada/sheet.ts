/**
 * Qormada in the browser: a pitch analysis (lib/daw/pitch.ts) → sheet music.
 * Repeated plucks are split, the tempo is estimated from the onsets (or set by
 * the musician), the melody is quantized and written as MusicXML. Pure: the
 * page re-runs it on every option change without analysing the audio again.
 *
 * Two styles. 'detailed' writes every measured event on a sixteenth grid at
 * one fixed tempo. 'teacher' writes the page a musician would hand a student:
 * octaves kept continuous over the whole melody, beats that follow the player,
 * an eighth-note grid, gaps up to a beat joined, a long note that was plucked
 * again and again written as one held note, the treble clef (a low instrument
 * is written one or two octaves up, as oud parts are), and the key without
 * sharps or flats when the scale has one. Playback stays at the sounding pitch. Measured on a real oud take against its engraved score in
 * docs/eval/QORMADA_SHEET.md.
 */

import type { PitchAnalysis } from '@/lib/daw/pitch';
import { ENVELOPE_HOP_SEC, smoothOctaves } from './melody';
import { melodyFromNeural, type NeuralNote } from './neural';
import { keyFifths, spell, toMusicXml } from './musicxml';
import { splitRepeatedNotes } from './onsets';
import { quantize, type QuantizedScore, type TimedNote } from './quantize';
import { estimateTempo, estimateTempoFromEnvelope, trackBeats } from './tempo';

export interface SheetOptions {
  title: string;
  /** Musician's tempo; null = use the estimate. */
  bpm: number | null;
  beatsPerBar: number;
  /** Semitones, applied to every note and to the key. */
  transpose: number;
  showCents: boolean;
  /** Solfège names (Do Re Mi) under the notes. */
  showSolfege?: boolean;
  includeOffScale: boolean;
  /** Join gaps shorter than a beat to the previous note. */
  legato: boolean;
  /** 'teacher' (default): a plain sheet a musician would write; 'detailed': every measured event. */
  style?: SheetStyle;
  /**
   * Simple style: the name the player gives the first note, as a pitch class
   * (0 = C … 7 = G). The sheet is then written in that key instead of the
   * plain one, for an instrument tuned away from concert pitch. Playback is
   * unchanged.
   */
  firstNote?: number | null;
}

export type SheetStyle = 'teacher' | 'detailed';

export interface SheetResult {
  xml: string;
  bpm: number;
  estimatedBpm: number | null;
  tempoConfidence: number | null;
  notes: number;
  offScale: number;
  measures: number;
  dropped: number;
  /** e.g. "E suspended pentatonic", in the written (transposed) key. */
  scaleName: string | null;
  /** Semitones the page is written above the sounding pitch (teacher style's plain key). */
  writtenShift: number;
  /** Octaves the page is written above the sounding pitch (teacher style's treble clef). */
  writtenOctaves: number;
  score: QuantizedScore;
  /** The player's beats in seconds (simple style), null on a fixed grid. */
  beatTimes: number[] | null;
}

const FALLBACK_BPM = 90;

/** Notes ready for notation: plucks split, from an analysis. */
export function melodyNotes(
  analysis: PitchAnalysis,
  style: SheetStyle = 'teacher',
  neural: readonly NeuralNote[] | null = null,
): TimedNote[] {
  // The simple style is written from the neural detector's notes when it ran and found a melody.
  if (style === 'teacher' && neural) {
    const line = melodyFromNeural(neural, analysis);
    if (line.length >= 2) return line;
  }
  const split = splitRepeatedNotes(analysis.notes, analysis.frames);
  // An octave move keeps the pitch class, so off-scale flags stay valid.
  return style === 'teacher' ? smoothOctaves(split).notes : split;
}

const MAJOR = new Set([0, 2, 4, 5, 7, 9, 11]);

/**
 * Smallest transposition (semitones, up first) that puts every scale note on
 * the white keys, or 0 when none within a tritone does.
 */
export function plainKeyShift(scalePcs: readonly number[]): number {
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    if (scalePcs.every((pc) => MAJOR.has((((pc + k) % 12) + 12) % 12))) return k;
  }
  return 0;
}

/** Nearest transposition (−5 … +6 semitones) that gives `midi` the pitch class `pc`. */
export function firstNoteShift(midi: number, pc: number): number {
  const d = (((pc - midi) % 12) + 12) % 12;
  return d > 6 ? d - 12 : d;
}

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

function pcName(pc: number, fifths: number): string {
  const s = spell(60 + pc, fifths);
  return s.step + (s.alter === 1 ? '♯' : s.alter === -1 ? '♭' : '');
}

export function buildSheet(
  analysis: PitchAnalysis & { envelope?: Float32Array },
  notes: readonly TimedNote[],
  opts: SheetOptions,
): SheetResult {
  const kept = opts.includeOffScale ? notes : notes.filter((n) => !n.offScale);
  // The whole recording's attacks (drums, plucks) when available; else the melody's onsets.
  const tempo =
    (analysis.envelope ? estimateTempoFromEnvelope(analysis.envelope, ENVELOPE_HOP_SEC) : null) ??
    estimateTempo(kept.map((n) => n.start));
  const teacher = (opts.style ?? 'teacher') === 'teacher';
  const roughBpm = opts.bpm ?? tempo?.bpm ?? FALLBACK_BPM;
  const beatTimes =
    teacher && analysis.envelope ? trackBeats(analysis.envelope, ENVELOPE_HOP_SEC, roughBpm) : null;
  // With tracked beats the tempo mark is the player's median beat.
  const bpm =
    beatTimes && opts.bpm === null
      ? Math.round(60 / median(beatTimes.slice(1).map((t, i) => t - beatTimes[i]!)))
      : roughBpm;
  const phaseSec = opts.bpm === null && tempo ? tempo.phaseSec : (kept[0]?.start ?? 0);

  const fit = analysis.fit;
  const soundingPcs = fit
    ? fit.degrees.map((d) => (((fit.tonic + d + opts.transpose) % 12) + 12) % 12)
    : null;
  const named = teacher && opts.firstNote != null && kept[0] ? opts.firstNote : null;
  const writtenShift =
    named !== null
      ? firstNoteShift(Math.round(kept[0]!.midi) + opts.transpose, named)
      : teacher && soundingPcs
        ? plainKeyShift(soundingPcs)
        : 0;
  const scalePcs = soundingPcs ? soundingPcs.map((pc) => (pc + writtenShift + 12) % 12) : null;
  // Octaves up that bring the melody's middle nearest the middle line of the treble staff (B4).
  const middle = median(kept.map((n) => n.midi)) + opts.transpose + writtenShift;
  const writtenOctaves =
    teacher && kept.length > 0 ? Math.max(0, Math.min(2, Math.round((71 - middle) / 12))) : 0;
  const shifted = kept.map((n) => ({
    ...n,
    midi: n.midi + opts.transpose + writtenShift + 12 * writtenOctaves,
  }));
  const score = quantize(shifted, {
    bpm,
    phaseSec,
    beatsPerBar: opts.beatsPerBar,
    fillGaps: opts.legato ? (teacher ? 4 : 3) : 0,
    ...(teacher ? { snapUnits: 2, joinRepeats: 3, fewestTies: true, spreadCollisions: true } : {}),
    ...(beatTimes ? { beatTimes } : {}),
  });

  const fifths = scalePcs ? keyFifths(scalePcs) : 0;
  const scaleName =
    fit && scalePcs ? `${pcName(scalePcs[0]!, fifths)} ${fit.modeLabel.toLowerCase()}` : null;
  const offset = Math.round(analysis.offsetCents);
  const tuning = `tuning ${offset === 0 ? '±' : offset > 0 ? '+' : '−'}${Math.abs(offset)} c from A440`;
  const caption = [
    scaleName,
    tuning,
    opts.transpose !== 0 ? `transposed ${opts.transpose > 0 ? '+' : ''}${opts.transpose}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  // A second line, so the page says how the written notes relate to what was played.
  const semis = Math.abs(writtenShift);
  const lower = [
    writtenOctaves === 1 ? 'an octave' : writtenOctaves === 2 ? 'two octaves' : null,
    semis !== 0 && writtenOctaves !== 0 ? `${semis} semitone${semis === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  const soundingNote =
    writtenShift === 0 && writtenOctaves === 0
      ? ''
      : writtenOctaves === 0
        ? `sounds ${semis} semitone${semis === 1 ? '' : 's'} ${writtenShift > 0 ? 'lower' : 'higher'} than written`
        : writtenShift >= 0
          ? `sounds ${lower.join(' and ')} lower than written`
          : `sounds ${12 * writtenOctaves - semis} semitones lower than written`;

  const xml = toMusicXml(score, {
    title: opts.title,
    bpm,
    scalePitchClasses: scalePcs,
    caption,
    soundingNote,
    showCents: opts.showCents,
    showSolfege: opts.showSolfege ?? false,
    ...(teacher ? { writtenShift, writtenOctaves } : {}),
  });
  return {
    xml,
    bpm,
    estimatedBpm: tempo?.bpm ?? null,
    tempoConfidence: tempo?.confidence ?? null,
    notes: kept.length - score.dropped,
    offScale: kept.filter((n) => n.offScale).length,
    measures: score.measures.length,
    dropped: score.dropped,
    scaleName,
    writtenShift,
    writtenOctaves,
    score,
    beatTimes,
  };
}
