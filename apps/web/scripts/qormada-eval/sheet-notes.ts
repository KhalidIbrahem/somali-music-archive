/**
 * Writes what the /transcribe page would engrave for one recording, as a flat
 * note list on the rhythm grid, so a sheet can be scored against a reference
 * score (apps/ai-service/scripts/qormada_sheet_score.py).
 *
 *   npx tsx scripts/qormada-eval/sheet-notes.ts --style teacher --out sheet.json take.wav
 *
 * `--cache <file>` stores the pitch analysis (the slow part) and reuses it.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { analyseMelody, type MelodyAnalysis, type MelodyOptions } from '@/lib/qormada/melody';
import type { NeuralNote } from '@/lib/qormada/neural';
import { neuralNotes } from './neural-node';
import { playbackMidi, recordingPlucks, strokes } from '@/lib/qormada/playback';
import { buildSheet, melodyNotes, type SheetStyle } from '@/lib/qormada/sheet';

const RATE = 44100;

function decode(path: string, rate = RATE): Float32Array {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 30 },
  );
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let style: SheetStyle = 'teacher';
  let out = 'sheet.json';
  let cache: string | null = null;
  let bpm: number | null = null;
  let neuralCache: string | null = null;
  let firstNote: number | null = null;
  let file = '';
  const melody: MelodyOptions = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--style') style = args[++i] as SheetStyle;
    else if (a === '--out') out = args[++i] ?? out;
    else if (a === '--cache') cache = args[++i] ?? null;
    else if (a === '--neural') neuralCache = args[++i] ?? null;
    else if (a === '--bpm') bpm = Number(args[++i]);
    else if (a === '--first-note') firstNote = Number(args[++i]);
    else file = a;
  }
  let analysis: MelodyAnalysis;
  if (cache && existsSync(cache)) {
    const j = JSON.parse(readFileSync(cache, 'utf8')) as MelodyAnalysis & { envelope: number[] };
    analysis = { ...j, envelope: Float32Array.from(j.envelope) };
  } else {
    const samples = decode(file);
    analysis = await analyseMelody(
      [samples],
      RATE,
      { startSec: 0, endSec: samples.length / RATE },
      melody,
    );
    if (cache)
      writeFileSync(cache, JSON.stringify({ ...analysis, envelope: [...analysis.envelope] }));
  }
  // --neural <cache.json>: also run the neural detector (simple style); cached like the analysis.
  let neural: NeuralNote[] | null = null;
  if (neuralCache) {
    if (existsSync(neuralCache))
      neural = JSON.parse(readFileSync(neuralCache, 'utf8')) as NeuralNote[];
    else {
      neural = await neuralNotes(file);
      writeFileSync(neuralCache, JSON.stringify(neural));
    }
  }
  const notes = melodyNotes(analysis, style, neural);
  const sheet = buildSheet(analysis, notes, {
    title: 'eval',
    bpm,
    beatsPerBar: 4,
    transpose: 0,
    showCents: false,
    includeOffScale: true,
    legato: true,
    style,
    firstNote,
  });
  // Simple style playback: the sheet's notes struck again at the recording's plucks.
  const plucks = recordingPlucks(analysis.frames, neural);
  const played = strokes(
    sheet.score,
    plucks,
    sheet.bpm,
    -(sheet.writtenShift + 12 * sheet.writtenOctaves),
  );
  writeFileSync(out.replace(/\.json$/, '') + '.playback.mid', playbackMidi(sheet, plucks));
  writeFileSync(
    out,
    JSON.stringify({
      strokes: played.length,
      style,
      bpm: sheet.bpm,
      unitsPerBeat: sheet.score.unitsPerBeat,
      scaleName: sheet.scaleName,
      rawNotes: notes,
      beatTimes: sheet.beatTimes,
      neuralNotes: neural?.length ?? null,
      measures: sheet.score.measures,
      xml: sheet.xml,
    }),
  );
}

void main();
