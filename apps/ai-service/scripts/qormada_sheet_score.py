"""Score a transcribed sheet against a reference score of the same melody.

Input: the JSON written by apps/web/scripts/qormada-eval/sheet-notes.ts (what
/transcribe would engrave) and a reference MIDI file. The two note sequences
are aligned by note name (pitch class, after the best transposition) with
Needleman-Wunsch, so the numbers do not depend on key, octave or tempo.

    python -m scripts.qormada_sheet_score --sheet sheet.json --ref Beerdilaacshe.midi

Reported: notes found in order / wrong / missing / extra, leaps of nine
semitones or more, matched notes in a different octave from the rest, how
often the time between two neighbouring matched notes equals the reference's
(in beats), and how busy the page is (note values, ties, rests).
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import mido


def ref_notes(path: Path) -> list[tuple[float, float, int]]:
    """(onset beats, duration beats, midi) for every note, in time order."""
    mid = mido.MidiFile(str(path))
    out: list[tuple[float, float, int]] = []
    for track in mid.tracks:
        t = 0
        on: dict[int, int] = {}
        for msg in track:
            t += msg.time
            if msg.type == "note_on" and msg.velocity > 0:
                on[msg.note] = t
            elif msg.type in ("note_off", "note_on") and msg.note in on:
                s = on.pop(msg.note)
                out.append((s / mid.ticks_per_beat, (t - s) / mid.ticks_per_beat, msg.note))
    return sorted(out)


def sheet_notes(sheet: dict) -> tuple[list[tuple[float, float, int]], dict]:
    """Tied events joined into notes; also the page statistics."""
    upb = sheet["unitsPerBeat"]
    notes: list[tuple[float, float, int]] = []
    pos = 0
    ties = rests = 0
    values: Counter[float] = Counter()
    for measure in sheet["measures"]:
        for ev in measure:
            if ev["midi"] is None:
                rests += 1
            else:
                values[ev["units"] / upb] += 1
                if ev["tieStop"] and notes:
                    s, d, m = notes[-1]
                    notes[-1] = (s, d + ev["units"] / upb, m)
                    ties += 1
                else:
                    notes.append((pos / upb, ev["units"] / upb, ev["midi"]))
            pos += ev["units"]
    return notes, {"ties": ties, "rests": rests, "written_values": dict(sorted(values.items()))}


def align(a: list[int], b: list[int]) -> list[tuple[int | None, int | None]]:
    """Global alignment of two pitch-class sequences (match 1, mismatch -1, gap -1)."""
    n, m = len(a), len(b)
    score = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        score[i][0] = -i
    for j in range(1, m + 1):
        score[0][j] = -j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            score[i][j] = max(
                score[i - 1][j - 1] + (1 if a[i - 1] == b[j - 1] else -1),
                score[i - 1][j] - 1,
                score[i][j - 1] - 1,
            )
    pairs: list[tuple[int | None, int | None]] = []
    i, j = n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0 and score[i][j] == score[i - 1][j - 1] + (1 if a[i - 1] == b[j - 1] else -1):
            pairs.append((i - 1, j - 1))
            i, j = i - 1, j - 1
        elif i > 0 and score[i][j] == score[i - 1][j] - 1:
            pairs.append((i - 1, None))
            i -= 1
        else:
            pairs.append((None, j - 1))
            j -= 1
    return pairs[::-1]


def score(sheet: dict, ref: list[tuple[float, float, int]]) -> dict:
    got, page = sheet_notes(sheet)
    ref_pc = Counter(m % 12 for _, _, m in ref)
    shift = max(range(12), key=lambda k: sum(min(ref_pc[(pc + k) % 12], c) for pc, c in Counter(m % 12 for _, _, m in got).items()))
    pairs = align([(m + shift) % 12 for _, _, m in got], [m % 12 for _, _, m in ref])
    matched = [(i, j) for i, j in pairs if i is not None and j is not None and (got[i][2] + shift) % 12 == ref[j][2] % 12]
    wrong = sum(1 for i, j in pairs if i is not None and j is not None) - len(matched)
    missing = sum(1 for i, j in pairs if i is None)
    extra = sum(1 for i, j in pairs if j is None)
    octs = Counter(got[i][2] + shift - ref[j][2] for i, j in matched)
    home = octs.most_common(1)[0][0] if octs else 0
    # Rhythm: time between neighbouring matched notes, in beats, against the reference.
    best = {"agree": 0, "pairs": 0, "factor": 1.0}
    for factor in (0.5, 1.0, 2.0):
        agree = total = 0
        for (i0, j0), (i1, j1) in zip(matched, matched[1:]):
            if j1 != j0 + 1:
                continue
            total += 1
            if abs((got[i1][0] - got[i0][0]) * factor - (ref[j1][0] - ref[j0][0])) < 0.01:
                agree += 1
        if agree >= best["agree"]:
            best = {"agree": agree, "pairs": total, "factor": factor}
    leaps = sum(1 for x, y in zip(got, got[1:]) if abs(y[2] - x[2]) >= 9)
    return {
        "style": sheet.get("style"),
        "bpm": sheet["bpm"],
        "notes": len(got),
        "ref_notes": len(ref),
        "found_in_order": len(matched),
        "wrong": wrong,
        "missing": missing,
        "extra": extra,
        "transposition_to_ref": shift,
        "leaps_ge_9": leaps,
        "ref_leaps_ge_9": sum(1 for x, y in zip(ref, ref[1:]) if abs(y[2] - x[2]) >= 9),
        "matched_in_other_octave": sum(c for k, c in octs.items() if k != home),
        "rhythm_agree": best["agree"],
        "rhythm_pairs": best["pairs"],
        "rhythm_rate": round(best["agree"] / best["pairs"], 3) if best["pairs"] else None,
        "rhythm_factor": best["factor"],
        "note_lengths_beats": dict(sorted(Counter(round(d, 2) for _, d, _ in got).items())),
        **page,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet", type=Path, nargs="+", required=True)
    ap.add_argument("--ref", type=Path, required=True)
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    ref = ref_notes(args.ref)
    rows = [score(json.loads(p.read_text()), ref) for p in args.sheet]
    for r in rows:
        print(json.dumps(r))
    if args.out:
        args.out.write_text(json.dumps(rows, indent=2) + "\n")


if __name__ == "__main__":
    main()
