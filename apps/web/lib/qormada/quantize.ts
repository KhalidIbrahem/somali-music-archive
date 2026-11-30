/**
 * Measured notes (seconds) → measures of notatable durations on a sixteenth
 * grid. One melodic line: overlaps are trimmed, gaps become rests, notes that
 * cross a barline or need two values are split and tied, and values inside a
 * beat never cross the beat, so the rhythm reads the way a musician writes it.
 */

export interface TimedNote {
  start: number;
  end: number;
  midi: number;
  deviationCents: number;
  offScale: boolean;
  confidence: number;
}

export interface QuantizeOptions {
  bpm: number;
  /** A beat time in seconds (from the tempo estimate); bars start on a beat. */
  phaseSec: number;
  beatsPerBar: number;
  /** Grid steps per beat; 4 = sixteenth notes. */
  unitsPerBeat?: number;
  /** Gaps up to this many grid steps extend the previous note (legato); 0 = off. */
  fillGaps?: number;
  /**
   * Tracked beat times in seconds. When given, a note's place is read between
   * the beats around it, so the grid follows the player; `bpm` and `phaseSec`
   * are then unused.
   */
  beatTimes?: readonly number[];
  /** Notes start and end on multiples of this many grid steps (2 = eighth notes). */
  snapUnits?: number;
  /**
   * Join a run of at least this many notes of one pitch, played back to back
   * over two beats or more, into one held note: a plucked instrument sustains
   * a long note by plucking it again. 0 = off.
   */
  joinRepeats?: number;
  /**
   * Start the first bar where the page needs the fewest ties: the beat tracker
   * may sit on the off-beats, and nothing says which beat is beat one. Tries
   * every start within one bar (in `snapUnits` steps); the music then opens
   * with a rest of that length.
   */
  fewestTies?: boolean;
  /** Two different notes on one grid step: move one to the neighbouring free step instead of dropping it. */
  spreadCollisions?: boolean;
}

export interface NotatedEvent {
  /** null = rest. */
  midi: number | null;
  units: number;
  tieStart: boolean;
  tieStop: boolean;
  /** A rest that fills its whole bar. */
  measureRest: boolean;
  deviationCents: number;
  offScale: boolean;
  /**
   * Notes only: when this notehead was played, in seconds on the clock of the
   * analysed notes. A tied continuation gets the note's start plus the written
   * length before it. Lets a page follow the recording through the sheet.
   */
  playedSec?: number;
  /** Notes only: when the note that this notehead belongs to stopped sounding (same clock). */
  endSec?: number;
}

export interface QuantizedScore {
  measures: NotatedEvent[][];
  unitsPerBeat: number;
  beatsPerBar: number;
  /** Notes dropped because another note already held their grid step. */
  dropped: number;
}

interface GridNote {
  s: number;
  e: number;
  note: TimedNote;
}

const VALUES = [16, 12, 8, 6, 4, 3, 2, 1];

/** Position in beats (fractional) of a time among tracked beats; extrapolates past both ends. */
export function beatPosition(beatTimes: readonly number[], t: number): number {
  const last = beatTimes.length - 1;
  if (t <= beatTimes[0]!) return (t - beatTimes[0]!) / (beatTimes[1]! - beatTimes[0]!);
  if (t >= beatTimes[last]!) {
    return last + (t - beatTimes[last]!) / (beatTimes[last]! - beatTimes[last - 1]!);
  }
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (beatTimes[mid]! <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - beatTimes[lo]!) / (beatTimes[hi]! - beatTimes[lo]!);
}

/**
 * Split `len` steps starting at bar position `pos` into readable values.
 * Inside a beat a value never crosses the beat; a value of a beat or more
 * starts on a beat, and in even meters a value of two beats or more, or a
 * dotted quarter, starts on beat 1 or 3. Rests use plain (undotted) values.
 */
export function decompose(
  pos: number,
  len: number,
  unitsPerBeat = 4,
  { beatsPerBar = 4, rest = false }: { beatsPerBar?: number; rest?: boolean } = {},
): number[] {
  const parts: number[] = [];
  let p = pos;
  let left = len;
  const evenMeter = beatsPerBar % 2 === 0;
  while (left > 0) {
    let take = 1;
    for (const d of VALUES) {
      if (d > left) continue;
      if (rest && (d === 3 || d === 6 || d === 12)) continue;
      const inBeat = p % unitsPerBeat;
      const needsStrong = d >= 2 * unitsPerBeat || d === (3 * unitsPerBeat) / 2;
      const strong = !evenMeter || !needsStrong || p % (2 * unitsPerBeat) === 0;
      if (d >= unitsPerBeat ? inBeat === 0 && strong : inBeat + d <= unitsPerBeat) {
        take = d;
        break;
      }
    }
    parts.push(take);
    p += take;
    left -= take;
  }
  return parts;
}

export function quantize(
  notes: readonly TimedNote[],
  {
    bpm,
    phaseSec,
    beatsPerBar,
    unitsPerBeat = 4,
    fillGaps = 0,
    beatTimes,
    snapUnits = 1,
    joinRepeats = 0,
    fewestTies = false,
    spreadCollisions = false,
  }: QuantizeOptions,
): QuantizedScore {
  const barUnits = beatsPerBar * unitsPerBeat;
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return { measures: [], unitsPerBeat, beatsPerBar, dropped: 0 };
  const beatSec = 60 / bpm;
  const unitSec = beatSec / unitsPerBeat;
  const first = sorted[0]!;
  const origin = phaseSec + Math.floor((first.start + unitSec / 2 - phaseSec) / beatSec) * beatSec;
  const warp = beatTimes && beatTimes.length >= 2 ? beatTimes : null;
  const snap = Math.max(1, Math.round(snapUnits));
  // Grid steps from the bar's first beat: between tracked beats, or on the fixed tempo.
  const firstBeat = warp
    ? Math.floor(beatPosition(warp, first.start) + snap / unitsPerBeat / 2)
    : 0;
  const exact = (t: number): number =>
    warp ? (beatPosition(warp, t) - firstBeat) * unitsPerBeat : (t - origin) / unitSec;
  const step = (t: number): number => Math.round(exact(t) / snap) * snap;

  const placed: GridNote[] = [];
  let dropped = 0;
  for (const note of sorted) {
    const s = Math.max(0, step(note.start));
    const e = Math.max(s + snap, step(note.end));
    const prev = placed[placed.length - 1];
    if (prev && s <= prev.s && spreadCollisions && note.midi !== prev.note.midi) {
      // Two different notes on one grid step (a quick turn): move the earlier one a step back
      // or this one a step on, whichever stays closer to where it was played, if that is
      // within one step. Otherwise fall through and keep one.
      const before = placed[placed.length - 2];
      const back = prev.s - snap;
      const costBack =
        back >= 0 && (!before || before.s < back)
          ? Math.abs(back - exact(prev.note.start))
          : Infinity;
      const costOn = Math.abs(prev.s + snap - exact(note.start));
      if (Math.min(costBack, costOn) <= snap) {
        if (costBack <= costOn) {
          prev.s = back;
          if (before && before.e > back) before.e = back;
        }
        prev.e = prev.s + snap;
        placed.push({ s: prev.e, e: Math.max(prev.e + snap, e), note });
        continue;
      }
    }
    if (prev && s <= prev.s) {
      // Same grid step: keep the longer of the two.
      if (e - s > prev.e - prev.s) placed[placed.length - 1] = { s: prev.s, e, note };
      dropped++;
      continue;
    }
    if (prev && s < prev.e) prev.e = s;
    placed.push({ s, e, note });
  }

  for (let i = 0; i + 1 < placed.length; i++) {
    const gap = placed[i + 1]!.s - placed[i]!.e;
    if (gap > 0 && gap <= fillGaps) placed[i]!.e = placed[i + 1]!.s;
  }

  if (joinRepeats > 1) {
    const joined: GridNote[] = [];
    for (let i = 0; i < placed.length;) {
      let j = i;
      while (
        j + 1 < placed.length &&
        placed[j + 1]!.note.midi === placed[i]!.note.midi &&
        placed[j + 1]!.s === placed[j]!.e
      ) {
        j++;
      }
      if (j - i + 1 >= joinRepeats && placed[j]!.e - placed[i]!.s >= 2 * unitsPerBeat) {
        joined.push({ ...placed[i]!, e: placed[j]!.e });
        dropped += j - i;
      } else {
        for (let k = i; k <= j; k++) joined.push(placed[k]!);
      }
      i = j + 1;
    }
    placed.length = 0;
    placed.push(...joined);
  }

  if (fewestTies) {
    const ties = (shift: number): number => {
      let count = 0;
      for (const g of placed) {
        let at = g.s + shift;
        const end = g.e + shift;
        let pieces = 0;
        while (at < end) {
          const pos = at % barUnits;
          const room = Math.min(end - at, barUnits - pos);
          pieces += decompose(pos, room, unitsPerBeat, { beatsPerBar }).length;
          at += room;
        }
        count += pieces - 1;
      }
      return count;
    };
    let bestShift = 0;
    let fewest = ties(0);
    for (let shift = snap; shift < barUnits; shift += snap) {
      const t = ties(shift);
      if (t < fewest) {
        fewest = t;
        bestShift = shift;
      }
    }
    for (const g of placed) {
      g.s += bestShift;
      g.e += bestShift;
    }
  }

  const total = Math.ceil(placed[placed.length - 1]!.e / barUnits) * barUnits;
  const spans: Array<{ s: number; e: number; note: TimedNote | null }> = [];
  let cursor = 0;
  for (const g of placed) {
    if (g.s > cursor) spans.push({ s: cursor, e: g.s, note: null });
    spans.push(g);
    cursor = g.e;
  }
  if (cursor < total) spans.push({ s: cursor, e: total, note: null });

  const measures: NotatedEvent[][] = Array.from({ length: total / barUnits }, () => []);
  for (const span of spans) {
    const pieces: Array<{ bar: number; pos: number; units: number }> = [];
    let at = span.s;
    while (at < span.e) {
      const bar = Math.floor(at / barUnits);
      const pos = at % barUnits;
      const room = Math.min(span.e - at, barUnits - pos);
      if (span.note === null && pos === 0 && room === barUnits) {
        pieces.push({ bar, pos, units: barUnits });
      } else {
        let p = pos;
        for (const units of decompose(pos, room, unitsPerBeat, {
          beatsPerBar,
          rest: span.note === null,
        })) {
          pieces.push({ bar, pos: p, units });
          p += units;
        }
      }
      at += room;
    }
    let before = 0;
    pieces.forEach((piece, i) => {
      const n = span.note;
      const playedSec = n ? n.start + (before * 60) / (bpm * unitsPerBeat) : undefined;
      before += piece.units;
      measures[piece.bar]!.push({
        midi: n ? n.midi : null,
        units: piece.units,
        tieStart: n !== null && i < pieces.length - 1,
        tieStop: n !== null && i > 0,
        measureRest: n === null && piece.units === barUnits,
        deviationCents: n ? n.deviationCents : 0,
        offScale: n ? n.offScale : false,
        ...(playedSec !== undefined && n ? { playedSec, endSec: n.end } : {}),
      });
    });
  }
  return { measures, unitsPerBeat, beatsPerBar, dropped };
}
