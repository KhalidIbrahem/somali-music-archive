import { describe, expect, it } from 'vitest';
import { yin, type MeasuredNote, type PitchFrame } from '@/lib/daw/pitch';
import {
  analyseMelody,
  fixOctaveJumps,
  highpass,
  onsetEnvelope,
  smoothOctaves,
  trackAgreement,
} from '../melody';
import { keyFifths, solfegeName, spell, toMusicXml } from '../musicxml';
import { splitRepeatedNotes } from '../onsets';
import { beatPosition, decompose, quantize, type TimedNote } from '../quantize';
import { buildSheet, melodyNotes, plainKeyShift } from '../sheet';
import { estimateTempo, estimateTempoFromEnvelope, trackBeats } from '../tempo';

const RATE = 44100;

/** Plucked tone: harmonic partials with an exponential decay (oud-like). */
function pluck(midi: number, sec: number): Float32Array {
  const hz = 440 * Math.pow(2, (midi - 69) / 12);
  const n = Math.round(sec * RATE);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const env = Math.min(1, i / 60) * Math.exp(-t * 3);
    out[i] =
      0.4 *
      env *
      (Math.sin(2 * Math.PI * hz * t) +
        0.4 * Math.sin(4 * Math.PI * hz * t) +
        0.2 * Math.sin(6 * Math.PI * hz * t));
  }
  return out;
}

function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const note = (start: number, end: number, midi: number, offScale = false): TimedNote => ({
  start,
  end,
  midi,
  deviationCents: 0,
  offScale,
  confidence: 0.9,
});

describe('tempo', () => {
  it('recovers the tempo of jittered eighth-note onsets', () => {
    const beat = 60 / 96;
    const onsets = Array.from(
      { length: 48 },
      (_, i) => 0.31 + (i * beat) / 2 + (((i * 7) % 5) - 2) * 0.004,
    );
    const est = estimateTempo(onsets);
    expect(est).not.toBeNull();
    expect(Math.abs(est!.bpm - 96)).toBeLessThanOrEqual(1);
    expect(est!.confidence).toBeGreaterThan(0.9);
  });

  it('needs at least four onsets', () => {
    expect(estimateTempo([0, 0.5, 1])).toBeNull();
  });
});

describe('rhythm', () => {
  it('keeps values inside the beat and starts long values on a beat', () => {
    expect(decompose(0, 16)).toEqual([16]);
    expect(decompose(1, 3)).toEqual([3]);
    expect(decompose(2, 4)).toEqual([2, 2]);
    expect(decompose(4, 12)).toEqual([4, 8]);
    expect(decompose(0, 8)).toEqual([8]);
    expect(decompose(0, 6)).toEqual([6]);
    expect(decompose(3, 6)).toEqual([1, 4, 1]);
    expect(decompose(4, 8, 4, { rest: true })).toEqual([4, 4]);
    expect(decompose(0, 12, 4, { beatsPerBar: 3, rest: true })).toEqual([8, 4]);
  });

  it('quantizes, fills rests and ties across the barline', () => {
    const beat = 0.5; // 120 BPM
    const q = quantize(
      [note(0, beat, 60), note(beat, 2 * beat, 62), note(3 * beat, 5 * beat, 64)],
      { bpm: 120, phaseSec: 0, beatsPerBar: 4 },
    );
    expect(q.measures).toHaveLength(2);
    const [m1, m2] = q.measures;
    expect(m1!.map((e) => [e.midi, e.units])).toEqual([
      [60, 4],
      [62, 4],
      [null, 4],
      [64, 4],
    ]);
    expect(m1![3]!.tieStart).toBe(true);
    expect(m2![0]).toMatchObject({ midi: 64, units: 4, tieStop: true });
    expect(m2!.slice(1).map((e) => e.midi)).toEqual([null, null]);
  });

  it('joins gaps shorter than a beat when legato is on', () => {
    const notes = [note(0, 0.1, 60), note(0.5, 0.6, 62), note(2, 2.1, 64)];
    const opts = { bpm: 120, phaseSec: 0, beatsPerBar: 4 };
    const plain = quantize(notes, opts).measures[0]!;
    const legato = quantize(notes, { ...opts, fillGaps: 3 }).measures[0]!;
    expect(plain.filter((e) => e.midi === null).length).toBeGreaterThan(2);
    // 60 fills its beat; 62 stays short (the next gap is three beats); rests remain.
    expect(legato[0]).toMatchObject({ midi: 60, units: 4 });
    expect(legato[1]).toMatchObject({ midi: 62, units: 1 });
  });

  it('keeps one note per grid step', () => {
    const q = quantize([note(0, 0.5, 60), note(0.01, 1.0, 62)], {
      bpm: 120,
      phaseSec: 0,
      beatsPerBar: 4,
    });
    expect(q.dropped).toBe(1);
    expect(q.measures[0]![0]!.midi).toBe(62);
  });
});

describe('notation', () => {
  it('picks the nearest key holding the pentatonic set', () => {
    expect(keyFifths([4, 7, 9, 11, 2])).toBe(0); // E minor pentatonic
    expect(keyFifths([6, 8, 10, 1, 3])).toBe(5); // F# major pentatonic → B major
    expect(keyFifths([10, 0, 2, 5, 7])).toBe(-1); // Bb major pentatonic → F major
  });

  it('spells notes from the key', () => {
    expect(spell(66, 1)).toEqual({ step: 'F', alter: 1, octave: 4 });
    expect(spell(70, -1)).toEqual({ step: 'B', alter: -1, octave: 4 });
    expect(spell(61, 0)).toEqual({ step: 'C', alter: 1, octave: 4 });
  });

  it('writes cents marks, red off-scale notes and accidentals once per bar', () => {
    const q = quantize(
      [
        { ...note(0, 0.5, 61, true), deviationCents: -32 },
        note(0.5, 1, 61, true),
        { ...note(1, 1.5, 64), deviationCents: 8 },
      ],
      { bpm: 120, phaseSec: 0, beatsPerBar: 4 },
    );
    const xml = toMusicXml(q, {
      title: 'Test <tune>',
      bpm: 120,
      scalePitchClasses: [4, 7, 9, 11, 2],
      caption: 'E minor pentatonic',
      showCents: true,
    });
    expect(xml).toContain('<work-title>Test &lt;tune&gt;</work-title>');
    expect(xml.match(/<accidental>sharp<\/accidental>/g)).toHaveLength(1);
    expect(xml).toContain('<text>−32</text>');
    expect(xml).not.toContain('<text>+8</text>');
    expect(xml.match(/color="#B3261E"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('names notes in fixed-do solfège under the note, cents on the line below', () => {
    expect(solfegeName({ step: 'G', alter: 0, octave: 4 })).toBe('Sol');
    expect(solfegeName({ step: 'F', alter: 1, octave: 4 })).toBe('Fa♯');
    expect(solfegeName({ step: 'B', alter: -1, octave: 4 })).toBe('Si♭');
    const q = quantize(
      [
        { ...note(0, 0.5, 67, true), deviationCents: -32 },
        note(0.5, 1, 69, true),
        note(1, 2.5, 72, true),
      ],
      { bpm: 120, phaseSec: 0, beatsPerBar: 4 },
    );
    const meta = {
      title: 't',
      bpm: 120,
      scalePitchClasses: [7, 9, 0, 2, 5],
      caption: '',
      showCents: true,
      showSolfege: true,
    };
    const xml = toMusicXml(q, meta);
    expect(xml).toContain('<lyric number="1"><syllabic>single</syllabic><text>Sol</text></lyric>');
    expect(xml).toContain('<text>La</text>');
    expect(xml).toContain('<text>Do</text>');
    expect(xml).toContain('<lyric number="2"><syllabic>single</syllabic><text>−32</text></lyric>');
    // a tied continuation gets no second name
    const names = xml.match(/<lyric number="1">/g) ?? [];
    const sounded = (xml.match(/<note[ >]/g) ?? []).length - (xml.match(/<rest/g) ?? []).length;
    const tieStops = (xml.match(/<tie type="stop"\/>/g) ?? []).length;
    expect(names.length).toBe(sounded - tieStops);
    expect(toMusicXml(q, { ...meta, showSolfege: false })).not.toContain('<text>Sol</text>');
  });
});

describe('melody mode', () => {
  const measured = (midi: number, i: number): MeasuredNote => ({
    start: i * 0.3,
    end: i * 0.3 + 0.25,
    midi,
    deviationCents: 0,
    confidence: 0.9,
    offScale: false,
    db: -20,
  });

  it('moves a lone octave slip back to its neighbours', () => {
    const line = [64, 62, 60, 50, 62, 64, 67].map(measured);
    const { notes, fixes } = fixOctaveJumps(line);
    expect(fixes).toBe(1);
    expect(notes.map((n) => n.midi)).toEqual([64, 62, 60, 62, 62, 64, 67]);
  });

  it('leaves a real leap alone when the octave move does not bring it closer', () => {
    const { fixes } = fixOctaveJumps([60, 62, 64, 69, 71, 72, 74].map(measured));
    expect(fixes).toBe(0);
  });

  it('high-pass removes the bass and keeps the melody', () => {
    const n = RATE;
    const bass = Float32Array.from({ length: n }, (_, i) =>
      Math.sin((2 * Math.PI * 55 * i) / RATE),
    );
    const tune = Float32Array.from({ length: n }, (_, i) =>
      Math.sin((2 * Math.PI * 440 * i) / RATE),
    );
    const rms = (x: Float32Array): number =>
      Math.sqrt(x.slice(RATE / 4).reduce((s, v) => s + v * v, 0) / (x.length - RATE / 4));
    const twice = (x: Float32Array): Float32Array => highpass(highpass(x, RATE, 150), RATE, 150);
    expect(rms(twice(bass))).toBeLessThan(0.03 * rms(bass));
    expect(rms(twice(tune))).toBeGreaterThan(0.9 * rms(tune));
  });

  it('measures how often two pitch tracks agree within 50 cents', () => {
    const f = (hz: number | null): PitchFrame => ({ t: 0, hz, clarity: 1, db: -20 });
    const a = [f(220), f(220), f(440), f(null), f(110)];
    const b = [f(222), f(330), f(440), f(440), f(null)];
    // Frames voiced in both: 3; within 50 c: 220/222 and 440/440.
    expect(trackAgreement(a, b)).toBeCloseTo(2 / 3);
  });

  it('keeps the direct track for a low solo voice', async () => {
    // Sung D2–A2 (73–110 Hz): the high-pass and the 100 Hz floor would lose it.
    const tune = concat([40, 43, 45, 38, 40, 43].map((m) => pluck(m, 0.6)));
    const a = await analyseMelody([tune], RATE, { startSec: 0, endSec: tune.length / RATE });
    expect(a.source).toBe('direct');
    expect(a.notes.map((n) => n.midi)).toContain(40);
  });

  it('keeps the high-passed track when a bass line sits under the melody', async () => {
    const tune = concat([69, 72, 74, 76, 74, 72, 69, 67].map((m) => pluck(m, 0.5)));
    const bass = concat([33, 33, 40, 40, 33, 33, 40, 40].map((m) => pluck(m, 0.5)));
    const mix = tune.map((v, i) => v + 1.4 * (bass[i] ?? 0));
    const a = await analyseMelody([mix], RATE, { startSec: 0, endSec: mix.length / RATE });
    expect(a.source).toBe('highpassed');
    const median = [...a.notes.map((n) => n.midi)].sort((x, y) => x - y)[a.notes.length >> 1]!;
    expect(median).toBeGreaterThanOrEqual(67);
  });

  it('finds the tempo of a drum pattern from the onset envelope', () => {
    const beat = 60 / 110;
    const audio = new Float32Array(Math.round(12 * RATE));
    for (let k = 0; k * beat < 11.8; k++) {
      const at = Math.round((0.2 + k * beat) * RATE);
      for (let i = 0; i < 2000; i++) audio[at + i] = Math.sin(i * 0.3) * Math.exp(-i / 300);
    }
    const est = estimateTempoFromEnvelope(onsetEnvelope(audio, RATE), 0.01);
    expect(est).not.toBeNull();
    expect(Math.abs(est!.bpm - 110)).toBeLessThanOrEqual(1);
    expect(Math.abs(((est!.phaseSec - 0.2 + beat) % beat) - 0)).toBeLessThan(0.03);
  });
});

describe('repeated plucks', () => {
  it('splits a held pitch where the level jumps again', () => {
    const frames: PitchFrame[] = [];
    for (let i = 0; i < 60; i++) {
      const t = i * 0.01;
      const db = i < 30 ? -10 - i : -10 - (i - 30); // decay, re-pluck at 0.30 s
      frames.push({ t, hz: 220, clarity: 0.95, db });
    }
    const held: MeasuredNote = {
      start: 0,
      end: 0.6,
      midi: 57,
      deviationCents: 0,
      confidence: 0.95,
      offScale: false,
      db: -20,
    };
    const parts = splitRepeatedNotes([held], frames);
    expect(parts).toHaveLength(2);
    expect(parts[0]!.end).toBeCloseTo(0.3, 2);
  });
});

describe('audio to sheet music', () => {
  it('transcribes a plucked pentatonic melody and Verovio engraves it', async () => {
    // A minor pentatonic at 100 BPM, eighth and quarter notes, repeated A plucks.
    const e = 0.3;
    const melody: Array<[number, number]> = [
      [57, e],
      [57, e],
      [60, e],
      [62, e],
      [64, 2 * e],
      [67, e],
      [64, e],
      [62, e],
      [60, e],
      [57, 2 * e],
      [57, e],
      [60, e],
      [62, 2 * e],
      [57, 4 * e],
    ];
    const audio = concat(melody.map(([m, d]) => pluck(m, d)));
    const analysis = await analyseMelody([audio], RATE, {
      startSec: 0,
      endSec: audio.length / RATE,
    });
    const notes = melodyNotes(analysis);
    expect(analysis.fit?.tonic).toBe(9);
    expect(notes.length).toBeGreaterThanOrEqual(melody.length - 2);

    const sheet = buildSheet(analysis, notes, {
      title: 'Test melody',
      bpm: null,
      beatsPerBar: 4,
      transpose: 0,
      showCents: true,
      includeOffScale: true,
      legato: true,
    });
    expect(Math.abs(sheet.bpm - 100)).toBeLessThanOrEqual(3);
    expect(sheet.scaleName).toBe('A minor pentatonic');

    const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([
      import('verovio/wasm'),
      import('verovio/esm'),
    ]);
    const toolkit = new VerovioToolkit(await createVerovioModule());
    expect(toolkit.loadData(sheet.xml)).toBeTruthy();
    expect(toolkit.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(toolkit.renderToSVG(1)).toContain('<svg');
    expect(toolkit.renderToMIDI().length).toBeGreaterThan(100);
  }, 60_000);
});

describe("teacher's sheet", () => {
  it('follows a player who speeds up, where one fixed tempo drifts off', () => {
    // Clicks from 100 to 110 BPM over 60 beats, envelope at 10 ms.
    const clicks: number[] = [];
    let t = 0.2;
    for (let i = 0; i < 60; i++) {
      clicks.push(t);
      t += 60 / (100 + (10 * i) / 59);
    }
    const env = new Float32Array(Math.ceil((t + 0.5) * 100));
    for (const c of clicks) env[Math.round(c * 100)] = 1;
    const beats = trackBeats(env, 0.01, 100);
    expect(beats).not.toBeNull();
    const near = (c: number): number => Math.min(...beats!.map((b) => Math.abs(b - c)));
    expect(clicks.filter((c) => near(c) <= 0.02).length).toBeGreaterThanOrEqual(56);
    // The last click on a fixed 100 BPM grid would be more than a beat late.
    expect(clicks[59]! - (0.2 + 59 * 0.6)).toBeLessThan(-0.6);
  });

  it('reads a time between tracked beats', () => {
    expect(beatPosition([1, 1.5, 2.1], 1.25)).toBeCloseTo(0.5);
    expect(beatPosition([1, 1.5, 2.1], 1.8)).toBeCloseTo(1.5);
    expect(beatPosition([1, 1.5, 2.1], 2.7)).toBeCloseTo(3);
  });

  it('moves a run of notes read an octave high back to the melody', () => {
    // G A read an octave up, then C D F as played: the fixed line rises by step.
    const line = [55, 57, 48, 50, 53, 55, 53, 50].map((midi) => ({ midi }));
    const { notes, moved } = smoothOctaves(line);
    expect(notes.map((n) => n.midi)).toEqual([43, 45, 48, 50, 53, 55, 53, 50]);
    expect(moved).toBe(2);
    // A melody that really leaps a fifth is left alone.
    expect(smoothOctaves([60, 67, 65, 62, 60].map((midi) => ({ midi }))).moved).toBe(0);
  });

  it('flags a weak fundamental as octave-lower evidence without changing the pitch', () => {
    // 110 Hz with a faint fundamental and a strong second harmonic.
    const rate = 11025;
    const x = new Float32Array(2048);
    for (let i = 0; i < x.length; i++) {
      const ph = (2 * Math.PI * 110 * i) / rate;
      x[i] = 0.12 * Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.1 * Math.sin(3 * ph);
    }
    const weak = yin(x, 0, 507, 11, 158, rate);
    expect(weak!.hz).toBeGreaterThan(200);
    expect(weak!.lowerOctave).toBe(true);
    const y = Float32Array.from({ length: 2048 }, (_, i) =>
      Math.sin((2 * Math.PI * 220 * i) / rate),
    );
    expect(yin(y, 0, 507, 11, 158, rate)!.lowerOctave).toBe(false);
  });

  it('lets the sound decide an octave the line cannot', () => {
    // G A D F: a fifth down from A is allowed by the line alone...
    const line = [55, 57, 50, 53].map((midi) => ({ midi }));
    expect(smoothOctaves(line).moved).toBe(0);
    // ...but with octave-lower evidence on G and A they move down and the line rises.
    const heard = [55, 57, 50, 53].map((midi, i) => ({ midi, lowerOctaveShare: i < 2 ? 0.9 : 0 }));
    expect(smoothOctaves(heard).notes.map((n) => n.midi)).toEqual([43, 45, 50, 53]);
  });

  it('snaps to eighth notes and writes a re-plucked long note as one held note', () => {
    // 120 BPM: C D, then G plucked four times over two beats, then E.
    const b = 0.5;
    const notes = [
      note(0, 0.45, 60),
      note(b, b + 0.4, 62),
      note(2 * b, 2 * b + 0.2, 67),
      note(2.5 * b, 2.5 * b + 0.2, 67),
      note(3.02 * b, 3 * b + 0.2, 67),
      note(3.5 * b, 4 * b - 0.05, 67),
      note(4 * b, 5 * b, 64),
    ];
    const beatTimes = Array.from({ length: 8 }, (_, i) => i * b);
    const score = quantize(notes, {
      bpm: 120,
      phaseSec: 0,
      beatsPerBar: 4,
      fillGaps: 4,
      beatTimes,
      snapUnits: 2,
      joinRepeats: 3,
    });
    const first = score.measures[0]!;
    expect(first.map((e) => [e.midi, e.units])).toEqual([
      [60, 4],
      [62, 4],
      [67, 8],
    ]);
    expect(first.some((e) => e.tieStart)).toBe(false);
    // Two plucks of one pitch stay two notes.
    const two = quantize([note(0, 0.45, 60), note(b, 2 * b, 60)], {
      bpm: 120,
      phaseSec: 0,
      beatsPerBar: 4,
      beatTimes,
      snapUnits: 2,
      joinRepeats: 3,
    });
    expect(two.measures[0]!.filter((e) => e.midi === 60).length).toBe(2);
  });

  it('starts the bar where the page needs the fewest ties', () => {
    // Quarter notes that all begin on the off-beat eighth of the tracked beats.
    const b = 0.5;
    const notes = Array.from({ length: 8 }, (_, i) => note((i + 0.5) * b, (i + 1.5) * b, 60 + i));
    const opts = {
      bpm: 120,
      phaseSec: 0,
      beatsPerBar: 4,
      beatTimes: Array.from({ length: 12 }, (_, i) => i * b),
      snapUnits: 2,
    };
    const ties = (fewestTies: boolean): number =>
      quantize(notes, { ...opts, fewestTies })
        .measures.flat()
        .filter((e) => e.tieStart).length;
    expect(ties(false)).toBe(8);
    expect(ties(true)).toBe(0);
  });

  it('finds the key without sharps or flats and writes a low part up in the treble clef', () => {
    // F♯ G♯ B C♯ E → one semitone up is G A C D F.
    expect(plainKeyShift([6, 8, 11, 1, 4])).toBe(1);
    expect(plainKeyShift([9, 0, 2, 4, 7])).toBe(0);
    const ev = (midi: number) => ({
      midi,
      units: 4,
      tieStart: false,
      tieStop: false,
      measureRest: false,
      deviationCents: 0,
      offScale: false,
    });
    const xml = toMusicXml(
      { measures: [[ev(67), ev(69), ev(72), ev(74)]], unitsPerBeat: 4, beatsPerBar: 4, dropped: 0 },
      {
        title: 't',
        bpm: 100,
        scalePitchClasses: [7, 9, 0, 2, 5],
        caption: '',
        showCents: false,
        writtenShift: 1,
        writtenOctaves: 2,
      },
    );
    expect(xml).toContain('<clef><sign>G</sign><line>2</line></clef>');
    expect(xml).toContain('<chromatic>-1</chromatic><octave-change>-2</octave-change>');
    expect(xml).toContain('<fifths>0</fifths>');
  });
});

describe('quick turns on the eighth grid', () => {
  const tn = (start: number, midi: number) => ({
    start,
    end: start + 0.12,
    midi,
    deviationCents: 0,
    offScale: false,
    confidence: 1,
  });
  const pitches = (o: Parameters<typeof quantize>[1]) =>
    quantize([tn(0, 60), tn(0.64, 62), tn(0.83, 60), tn(1.1, 62)], o)
      .measures.flat()
      .filter((e) => e.midi !== null && !e.tieStop)
      .map((e) => e.midi);
  const base = { bpm: 120, phaseSec: 0, beatsPerBar: 4, snapUnits: 2 };

  it('keeps both notes that land on one step by moving one to the free neighbour', () => {
    expect(pitches(base)).toEqual([60, 62, 62]);
    expect(pitches({ ...base, spreadCollisions: true })).toEqual([60, 62, 60, 62]);
  });
});

describe('neural melody line', () => {
  const analysis = {
    durationSec: 4,
    frames: [],
    offsetCents: 0,
    fit: null,
    notes: [],
  };
  const n = (start: number, midi: number, amp = 0.6, len = 0.2) => ({
    start,
    end: start + len,
    midi,
    amp,
  });

  it('keeps one note per pluck: octave doubles join on the lower, else the stronger wins', async () => {
    const { onePerPluck } = await import('../neural');
    const out = onePerPluck([n(0, 56), n(0.02, 44, 0.5), n(1, 47, 0.4), n(1.03, 52, 0.7)]);
    expect(out.map((x) => x.midi)).toEqual([44, 52]);
  });

  it('writes a re-plucked note once and keeps a later repeat', async () => {
    const { melodyFromNeural } = await import('../neural');
    const line = melodyFromNeural([n(0, 50), n(0.25, 50), n(0.5, 52), n(1.5, 52)], analysis);
    expect(line.map((x) => x.midi)).toEqual([50, 52, 52]);
    expect(line[0]!.end).toBeCloseTo(0.45);
  });

  it('lets the last note last as long as the pitch track still hears it', async () => {
    const { melodyFromNeural } = await import('../neural');
    const hz = 440 * 2 ** ((52 - 69) / 12);
    const frames = Array.from({ length: 150 }, (_, i) => ({
      t: 1 + i * 0.01,
      hz: i < 120 ? hz : null,
      clarity: 0.9,
      db: -20,
    }));
    const line = melodyFromNeural([n(0, 50), n(1, 52, 0.6, 0.12)], { ...analysis, frames });
    expect(line[1]!.end).toBeCloseTo(2.19, 1);
    expect(line[0]!.end).toBeCloseTo(0.2);
  });

  it('holds a note while the pitch track hears it and writes a steady pitch the network missed', async () => {
    const { fillFromPitchTrack } = await import('../neural');
    const hzOf = (m: number): number => 440 * 2 ** ((m - 69) / 12);
    // 0–1 s: 42 the whole time (the network wrote only a fragment); 1–1.5 s: 45, unwritten;
    // 1.5–1.6 s: 47, too short; 2 s: the next written note; after 3 s: a very quiet 49.
    const frames = Array.from({ length: 400 }, (_, i) => {
      const t = i * 0.01;
      const midi = t < 1 ? 42 : t < 1.5 ? 45 : t < 1.6 ? 47 : t >= 3 ? 49 : null;
      return { t, hz: midi === null ? null : hzOf(midi), clarity: 0.9, db: t >= 3 ? -70 : -20 };
    });
    const out = fillFromPitchTrack([n(0.1, 42, 0.6, 0.2), n(2, 44)], { ...analysis, frames });
    expect(out.map((x) => x.midi)).toEqual([42, 45, 44]);
    expect(out[0]!.end).toBeCloseTo(0.99, 1);
    expect(out[1]!.start).toBeCloseTo(1.0, 1);
    expect(out[1]!.end).toBeCloseTo(1.49, 1);
  });

  it('writes an opening note the network was too late to see', async () => {
    const { fillFromPitchTrack } = await import('../neural');
    const hzOf = (m: number): number => 440 * 2 ** ((m - 69) / 12);
    // 0.18–0.36 s: 42, then the first note the network wrote.
    const frames = Array.from({ length: 100 }, (_, i) => {
      const t = i * 0.01;
      return { t, hz: t >= 0.18 && t < 0.36 ? hzOf(42) : null, clarity: 0.9, db: -20 };
    });
    const out = fillFromPitchTrack([n(0.37, 44), n(0.9, 47)], { ...analysis, frames });
    expect(out.map((x) => x.midi)).toEqual([42, 44, 47]);
  });

  it('writes the sheet from the name the player gives the first note', async () => {
    const { firstNoteShift } = await import('../sheet');
    expect(firstNoteShift(44, 7)).toBe(-1);
    expect(firstNoteShift(44, 9)).toBe(1);
    expect(firstNoteShift(43, 7)).toBe(0);
    const notes: TimedNote[] = [44, 47, 49, 52, 54, 52, 49, 44].map((midi, i) => ({
      start: i * 0.5,
      end: i * 0.5 + 0.45,
      midi,
      deviationCents: 0,
      offScale: false,
      confidence: 0.9,
    }));
    const base = {
      title: 't',
      bpm: 120,
      beatsPerBar: 4,
      transpose: 0,
      showCents: false,
      includeOffScale: true,
      legato: true,
    };
    const sheet = buildSheet({ ...analysis, durationSec: 4 }, notes, { ...base, firstNote: 7 });
    expect(sheet.writtenShift).toBe(-1);
    expect(sheet.xml).toMatch(/<step>G<\/step>/);
    expect(buildSheet({ ...analysis, durationSec: 4 }, notes, base).writtenShift).toBe(0);
  });

  it('is used by the simple style only, and only when it found a melody', async () => {
    const { melodyNotes } = await import('../sheet');
    const heard = [n(0, 50), n(0.5, 52), n(1, 54)];
    expect(melodyNotes(analysis, 'teacher', heard)).toHaveLength(3);
    expect(melodyNotes(analysis, 'detailed', heard)).toHaveLength(0);
    expect(melodyNotes(analysis, 'teacher', [n(0, 50)])).toHaveLength(0);
  });

  it('resamples to 22.05 kHz and cuts the chosen span', async () => {
    const { monoSpan, toNeuralRate } = await import('../neural');
    const ch = Float32Array.from({ length: 44100 }, (_, i) =>
      Math.sin((2 * Math.PI * 220 * i) / 44100),
    );
    const span = monoSpan([ch, ch], 44100, 0.5, 1);
    expect(span.length).toBe(22050);
    const down = toNeuralRate(span, 44100);
    expect(down.length).toBe(11025);
    let crossings = 0;
    for (let i = 1; i < down.length; i++) if (down[i - 1]! < 0 && down[i]! >= 0) crossings++;
    expect(crossings).toBeGreaterThanOrEqual(109);
    expect(crossings).toBeLessThanOrEqual(111);
  });
});

describe('playback that keeps repeated plucks', () => {
  const score = {
    unitsPerBeat: 4,
    beatsPerBar: 4,
    dropped: 0,
    measures: [
      [
        // One written half note (tied 4 + 4), played from 1.0 s to 2.0 s, then a quarter.
        {
          midi: 67,
          units: 4,
          tieStart: true,
          tieStop: false,
          measureRest: false,
          deviationCents: 0,
          offScale: false,
          playedSec: 1,
          endSec: 2,
        },
        {
          midi: 67,
          units: 4,
          tieStart: false,
          tieStop: true,
          measureRest: false,
          deviationCents: 0,
          offScale: false,
          playedSec: 1.5,
          endSec: 2,
        },
        {
          midi: 70,
          units: 4,
          tieStart: false,
          tieStop: false,
          measureRest: false,
          deviationCents: 0,
          offScale: false,
          playedSec: 2,
          endSec: 2.5,
        },
        {
          midi: null,
          units: 4,
          tieStart: false,
          tieStop: false,
          measureRest: false,
          deviationCents: 0,
          offScale: false,
        },
      ],
    ],
  };

  it('strikes a written note again at each pluck inside it, and only for its own name', async () => {
    const { strokes } = await import('../playback');
    const plucks = [
      { t: 1.02, midi: 43 }, // the note's own attack: not a re-pluck
      { t: 1.25, midi: 43 }, // same name, lower octave (sounding shift −24)
      { t: 1.5, midi: null }, // seen in the level only
      { t: 1.7, midi: 50 }, // another note: ignored
      { t: 2.2, midi: null },
    ];
    const out = strokes(score, plucks, 120, -24);
    const r = (x: number): number => Math.round(x * 100) / 100;
    expect(out.map((s) => [r(s.start), r(s.units), s.midi])).toEqual([
      [0, 2, 67],
      [2, 2, 67],
      [4, 4, 67],
      [8, 1.6, 70],
      [9.6, 2.4, 70],
    ]);
    expect(strokes(score, [], 120).map((s) => s.units)).toEqual([8, 4]);
  });

  it('finds strokes in the level and writes a playable MIDI file', async () => {
    const { levelPlucks, strokesToMidi } = await import('../playback');
    const frames = Array.from({ length: 100 }, (_, i) => ({
      t: i * 0.01,
      hz: 200,
      clarity: 0.9,
      db: -20 - (i % 50) * 0.5,
    }));
    expect(levelPlucks(frames, 5).map((p) => p.t)).toEqual([0.5]);
    const bytes = strokesToMidi([{ start: 0, units: 4, midi: 67 }], {
      bpm: 120,
      unitsPerBeat: 4,
      soundingShift: -24,
    });
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect([...bytes]).toContain(0x90);
    expect(bytes[bytes.indexOf(0x90) + 1]).toBe(43);
    expect([...bytes.slice(-3)]).toEqual([0xff, 0x2f, 0x00]);
  });
});
