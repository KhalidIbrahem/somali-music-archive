# Qormada: the simple sheet style, measured on a real oud take

2026-11-27, branch `teacher-sheet`. `/transcribe` now has two sheet styles.
**Simple** (the default) writes the page a teacher would hand a student.
**Detailed** is the previous output, unchanged: every measured event on a
sixteenth grid at one fixed tempo.

## Why

Khalid recorded the Beerdilaacshe melody on oud into the page's microphone
(74.6 s, plain melody) and reported that the sheet and its playback were far
from the song. Scored note by note against the engraved score on the site
(`apps/web/public/scores/beerdilaacshe/Beerdilaacshe.midi`, 126 notes), the
old output had mostly the right note names but four faults:

| fault                                 | cause found                                                                                                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rhythm drifts away from the playing   | One fixed tempo for the whole take. The estimate was 117.5 BPM, the playing about 120 and not steady; over 146 beats the grid ends up about three beats off                                                   |
| Octave jumps (17; the score has none) | Low strings read an octave high. In those notes the double period fits clearly better than the detected one, the pattern of a weak fundamental (a small microphone), where the detector takes the half period |
| 78 notes too many                     | A long note that is plucked again and again is written as many short notes; slides and decays become notes                                                                                                    |
| Hard to read                          | Bass clef, three sharps, seven note values down to a sixteenth, 66 ties, 38 rests                                                                                                                             |

## What the simple style does

| rule                                                                                                                                                             | where                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Beats follow the player (dynamic-programming beat tracker on the onset envelope, Ellis 2007); a note's place is read between the beats around it                 | `lib/qormada/tempo.ts` `trackBeats`, `lib/qormada/quantize.ts` `beatTimes` |
| Octaves are chosen over the whole melody (Viterbi): steps beyond a fifth are expensive, and a note whose double period fits clearly better is cheap to move down | `lib/daw/pitch.ts` `lowerOctave`, `lib/qormada/melody.ts` `smoothOctaves`  |
| Eighth-note grid; gaps up to a beat are joined                                                                                                                   | `quantize` `snapUnits`, `fillGaps`                                         |
| Three or more back-to-back notes of one pitch over two beats or more become one held note                                                                        | `quantize` `joinRepeats`                                                   |
| The first bar starts where the page needs the fewest ties                                                                                                        | `quantize` `fewestTies`                                                    |
| Treble clef: a low instrument is written one or two octaves up, as oud parts are                                                                                 | `lib/qormada/sheet.ts`                                                     |
| The key without sharps or flats when the scale has one; the page says how far it sounds from the written notes, and playback stays at the played pitch           | `sheet.ts` `plainKeyShift`, MusicXML `<transpose>`                         |

No model was trained. There is no set of Somali recordings with correct
sheets to train on; these are rules, each tied to a measured fault.

## Result on the take

`apps/web/scripts/qormada-eval/sheet-notes.ts` writes what the page would
engrave; `apps/ai-service/scripts/qormada_sheet_score.py` aligns it to the
reference by note name (Needleman-Wunsch), so key, octave and tempo do not
affect the note counts.

|                                                   | engraved score         | detailed (before)  | simple                 |
| ------------------------------------------------- | ---------------------- | ------------------ | ---------------------- |
| Notes written                                     | 126                    | 199                | 134                    |
| Score notes found in order                        | —                      | 104                | 96                     |
| Wrong note                                        | —                      | 17                 | 11                     |
| Missing                                           | —                      | 5                  | 19                     |
| Extra                                             | —                      | 78                 | 27                     |
| Leaps of nine semitones or more                   | 0                      | 17                 | 2                      |
| Matched notes in a different octave from the rest | —                      | 20                 | 10                     |
| Time to the next note equals the score's          | —                      | 19 of 82 (23 %)    | 29 of 72 (40 %)        |
| Ties / rests                                      | —                      | 66 / 38            | 34 / 9                 |
| Shortest note value                               | eighth                 | sixteenth          | eighth                 |
| Clef and key                                      | treble, no accidentals | bass, three sharps | treble, no accidentals |

Numbers: `data/eval_qormada/sheet_khalid_test_2026-11-26.json`. The recording
stays local (`data/raw_incoming/khalid_test_2026-11-26/`).

## What it does not fix

- **It finds fewer of the score's notes (96 against 104) and misses more (19
  against 5).** Joining re-plucked notes also joins some real repeated notes,
  and the eighth grid drops anything shorter.
- **Rhythm agrees with the score 40 % of the time.** Most of the rest is an
  eighth written where the score has a quarter or the reverse. How much of
  that is the player and how much the software is not known: nobody has
  marked this take by hand.
- **About one note in ten is the wrong note name**, in both styles. In the
  first bar the score has G A C A C D and the page has G A A D: the pitch
  detector reads A where the score has C, twice. A likely cause is the A
  string still ringing under a quieter C; that has not been checked. It needs
  a better pitch detector for plucked strings, not a layout rule.
- One take, one player, one instrument. The rules' settings (a fifth, three
  repeats, two beats) were chosen on it.
- Nobody has compared the playback with the recording by ear yet.

## No change for other recordings

The detailed style reproduces the published benchmark numbers exactly, and the
simple style's notes score the same within noise (`eval_qormada.py`, note F1,
onset and pitch):

|                                       | detailed | simple style's notes |
| ------------------------------------- | -------- | -------------------- |
| vocadito, 40 singers                  | 0.687    | 0.685                |
| synthetic Somali-style set, 120 files | 0.820    | 0.819                |

A first version of the octave rule changed the detected pitch frame by frame.
It removed every octave jump on the take but lowered the synthetic set from
0.820 to 0.772 (it halved real notes), so it was replaced by the per-note
evidence above.

## Checks

271 vitest tests (8 new) and 11 audio-rights tests pass, `tsc --noEmit` clean,
production build passes. Headless Chrome on the production build with the
take's own `.webm`: simple style engraves 134 notes in the treble clef with no
key signature, switching to detailed gives 199 notes; no sideways scroll at
1280 and 390 px, no console errors, MusicXML and MIDI download links present.

## Correction, 2026-11-27 (later the same day)

Khalid listened to the Simple style and judged it no closer than before: one
passage close, the rest not. The numbers above overstated the result.

- **"Found in order" is a weak measure.** The melody uses five note names, so
  any long sequence aligns well with any other. The same 134 notes in shuffled
  order still "find" 74 of the 126 score notes on average (best of 200
  shuffles: 81). The real figure of 96 is only about 22 above chance.
- **Measured in time** (the recording aligned to the score by chroma DTW, a
  note counted when it has the right name and starts within 100 ms): precision
  0.38, recall 0.61, F 0.47 for the notes behind the Simple page. The alignment
  itself is approximate, so this is a rough figure too.
- **The take is not the score note for note.** About 266 clear plucks against
  126 score notes; the median gap between plucks is 0.26 s (an eighth note at
  this tempo). Of 201 detected notes, 87 have no score note of that name within
  0.3 s, and 60 of those 87 are also reported by an independent detector
  (Basic Pitch), so most of them are probably in the playing (re-plucks,
  passing notes), not detector errors. Not confirmed by ear.
- **Basic Pitch (Spotify, Apache-2.0) hears somewhat more of the tune**: 106 of
  126 score notes have a same-name note within 0.3 s, against 96 for the
  current detector (114 for either). On the time measure it is F 0.51 to 0.55
  after merging re-plucks, against 0.47 to 0.52. Not a decisive difference.
  Tested in Python only; nothing in the app uses it.

No rule set tried here turns this take into the engraved score. Three local
renderings for a listening comparison are in
`data/raw_incoming/khalid_test_2026-11-26/listen_2026-11-27/` (never public).

## Neural note detector for the Simple style, 2026-11-29

Khalid compared three local renderings by ear (2026-11-29) and judged the one
built from Basic Pitch notes, snapped to the beat, "close". The Simple style
now takes its notes from Basic Pitch (Spotify, Apache-2.0; `@spotify/basic-pitch`
1.0.1 on TensorFlow.js, model served from `/models/basic-pitch`, 0.9 MB, run in
the browser, nothing uploaded): `apps/web/lib/qormada/neural.ts`. Octave
doubles of one pluck become one note, the octave line is smoothed as before,
and the same note again within 0.4 s is written once. The scale, tuning offset
and cents still come from the YIN analysis. If the network cannot run, the page
falls back to the previous detector. The Detailed style is unchanged.

The same take, the page as engraved, placed in time by the tracked beats and
compared with the score aligned to the recording (approximate, see above):

| | Simple, YIN notes | Simple, Basic Pitch notes |
| --- | --- | --- |
| Notes on the page (score: 126) | 134 | 156 |
| Score notes with a same-name page note within 0.3 s | 84 | 95 |
| Page notes with no such score note | 49 | 64 |
| One-to-one within 0.15 s: precision / recall / F | 0.54 / 0.58 / 0.56 | 0.54 / 0.67 / 0.60 |
| Leaps of nine semitones or more | 2 | 1 |
| Ties / rests | 34 / 9 | 35 / 9 |

More of the tune is on the page; it is still not the engraved score, and the
take has about twice the score's plucks. One take, one listener.

Two further changes the same evening, after Khalid heard a wrong note at the end:

- **Quick turns.** Two different notes that round to the same eighth-note step
  used to leave one note; the last bar's C♯ B C♯ became C♯ C♯. One of the two
  is now moved to the free neighbouring step when that is within one step of
  where it was played (`spreadCollisions` in `quantize.ts`). On the take: 165
  notes on the page, 99 of 126 score notes with a same-name page note within
  0.3 s (was 95), precision / recall / F 0.53 / 0.70 / 0.60.
- **The last note** lasts as long as the pitch track still hears it (it has no
  next note to set its length).

**Singing is worse with this detector.** vocadito, note F (onset and pitch),
simple style: 0.685 [0.655, 0.714] with the YIN notes, 0.519 [0.486, 0.552]
with Basic Pitch. Two measures tried for telling a plucked recording from a
sung one (level decay inside notes; share of notes with a sharp attack) did not
separate the take from the singing set, so the page asks: **Instrument**,
"One plucked instrument alone" (default, Basic Pitch) or "Voice, band, flute or bowed" (YIN). The
benchmark figures in `QORMADA_EVAL.md` are for the second setting.

**It is also worse with accompaniment, and on the synthesised test set.**
Synthetic Somali-style set (120 files, Karplus-Strong plucks and sung-style
tones), note F, simple style, measured 2026-11-30
(`data/eval_qormada/synth_v4.json`):

| files                    | YIN notes | Basic Pitch |
| ------------------------ | --------- | ----------- |
| all 120                  | 0.819     | 0.548       |
| melody alone (24)        | 0.996     | 0.822       |
| with noise (24)          | 0.994     | 0.877       |
| with bass (24)           | 0.767     | 0.396       |
| with bass and drums (24) | 0.689     | 0.324       |
| full mix (24)            | 0.649     | 0.320       |

Basic Pitch hears every instrument, and the one-note-per-pluck step then often
keeps the bass. So the only evidence for the neural detector is one real solo
oud take (more score notes found, and Khalid's ear); every benchmark the
project has favours the YIN notes. The menu therefore reads "One plucked
instrument alone" against "Voice, band, flute or bowed". Whether the default
should stay on the neural detector needs more real solo recordings with
written sheets.

Reproduce: `npx tsx scripts/qormada-eval/sheet-notes.ts --style teacher --neural <cache.json> --out sheet.json take.wav`.

## Held notes, missed low notes and the player's key, 2026-11-30

Khalid by ear: most of the take is close, "many places" are not detected, and
the song starts on Sol (fifth course, ring finger).

- **Missed notes.** Of 349 attacks in the take, 45 fell where the melody line
  had no note at all, mostly low notes held with repeated strokes (F♯2 at 7.6 s
  for 0.9 s, at 23.5 s, at 62.4 s for 1.6 s). Basic Pitch wrote a fragment or
  nothing there; the YIN track heard the note throughout. `fillFromPitchTrack`
  in `neural.ts` now holds each note while the pitch track still hears its name
  (never past the next note) and writes a steady scale pitch of 0.2 s or more
  that has no note. Attacks with no note: 45 → 23 (most of the rest are after
  the last note or before the first). Page: 166 notes, 100 of 126 score notes
  within 0.3 s (was 99), rests 9 → 4. Another 80 to 100 attacks are re-plucks
  inside a note the sheet writes once, by design.
- **The player's key.** The first note sounds G♯2 − 7 c: the oud is about a
  semitone above concert pitch, so the page wrote A where the player says Sol.
  New control "First note is" (simple style): the sheet is written so the first
  note has that name (`firstNote` in `SheetOptions`, `firstNoteShift`). With
  Sol the take reads G B♭ C E♭ F in two flats. Playback is unchanged. It relies
  on the first detected note being right.

## Following the recording, 2026-11-30

"Play the recording and follow the sheet" plays the person's own recording and
lights the notehead being played (`playedSec` on each notated event in
`quantize.ts`; the page matches it to Verovio's noteheads in order). The
original, not a synthesiser, is what is heard, with the transcription shown
against it. Checked in headless Chrome on the take at 1280 and 390 px: note 9
of 202 lit at 2.9 s, note 121 at 41.4 s, stays lit on pause, 0 console errors.

## Playback keeps the repeated plucks, 2026-11-30

Khalid asked for it: the simple sheet still writes a re-plucked note once, but
"Listen to the sheet music" now strikes that note again wherever the recording
does (`lib/qormada/playback.ts`). Strokes come from two places: Basic Pitch's
own note starts (counted only for a written note of the same name) and rises
in level of 5 dB or more over the previous 50 ms. Against librosa's onset
detector on the take, 0.94 of level rises at 4 dB and 0.99 at 6 dB are attacks;
the page's three-band onset envelope was tried first and rejected (0.5). The
take: 166 written notes, 204 strokes. The player's file is written by the page
(one track, nylon-string guitar, sounding pitch); "Download MIDI" is still the
sheet as written. Checked on the real page: plays, guitar samples load, 0
console errors.

## 2026-12-02: the published take was replaced

Khalid supplied a new take of the same melody (78 s) and asked for it to replace
the one on `/transcribe`. The numbers above describe the take of 2026-11-26. Both
takes, same code, against the engraved score with the alignment scorer:

| take | tempo found | page notes | found in order | wrong | missing | extra |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-26 (published until now) | 118 | 166 | 111 | 7 | 8 | 48 |
| 2026-12-02 (published now) | 122 | 166 | 113 | 6 | 7 | 47 |

"Found in order" is the measure shown earlier to be near chance when used
alone; it is given here only to show the two takes behave alike.
