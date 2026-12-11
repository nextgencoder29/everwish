#!/usr/bin/env python3
"""
Composes Everwish's five original background tracks from code and writes
public/audio/<name>.mp3 and .ogg (needs numpy and ffmpeg).

Everything here is synthesized: no samples, no recordings and no third-party
melodies. Chord progressions are common harmony; the melodies come from a
seeded generator, so each run produces the same files.

    python3 scripts/compose-music.py
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

SR = 44100
LOUDNESS = "loudnorm=I=-18:TP=-2:LRA=11"  # quiet background level, same for every track
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")

NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6,
        "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def midi(name: str, octave: int) -> int:
    return 12 * (octave + 1) + NOTE[name]


# ---------- instruments (mono, return a float array) ----------

def _t(dur: float) -> np.ndarray:
    return np.arange(int(dur * SR)) / SR


def piano(f: float, dur: float, vel: float = 0.6) -> np.ndarray:
    t = _t(dur + 1.6)
    out = np.zeros_like(t)
    for k, amp in enumerate([1.0, 0.45, 0.22, 0.12, 0.06, 0.03], start=1):
        fk = f * k * (1 + 0.0004 * k * k)  # slight string stiffness
        decay = 2.2 + 0.9 * k
        out += amp * np.sin(2 * np.pi * fk * t) * np.exp(-decay * t * (f / 440) ** 0.3)
    attack = np.minimum(t / 0.004, 1)
    release = np.clip((dur + 1.6 - t) / 1.6, 0, 1) ** 2
    return vel * out * attack * release * 0.35


def bell(f: float, dur: float, vel: float = 0.5) -> np.ndarray:
    t = _t(dur + 2.5)
    out = np.zeros_like(t)
    for ratio, amp, decay in [(1, 1.0, 1.2), (2.0, 0.35, 2.0), (2.76, 0.3, 2.6), (5.4, 0.12, 4.5), (8.93, 0.05, 7.0)]:
        out += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-decay * t)
    return vel * out * np.minimum(t / 0.002, 1) * 0.25


def music_box(f: float, dur: float, vel: float = 0.5) -> np.ndarray:
    t = _t(dur + 1.8)
    out = (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 3.01 * t) * np.exp(-6 * t)
           + 0.15 * np.sin(2 * np.pi * f * 5.98 * t) * np.exp(-10 * t))
    return vel * out * np.exp(-2.4 * t) * np.minimum(t / 0.0015, 1) * 0.28


def pad(f: float, dur: float, vel: float = 0.35) -> np.ndarray:
    t = _t(dur + 1.5)
    out = np.zeros_like(t)
    for detune in (-0.12, 0.0, 0.11):
        fd = f * 2 ** (detune / 12)
        for k, amp in enumerate([1.0, 0.35, 0.15, 0.06], start=1):
            out += amp * np.sin(2 * np.pi * fd * k * t + detune * 7)
    shimmer = 1 + 0.08 * np.sin(2 * np.pi * 0.25 * t)
    env = np.minimum(t / 1.2, 1) * np.clip((dur + 1.5 - t) / 1.5, 0, 1)
    return vel * out * shimmer * env * 0.06


def soft_bass(f: float, dur: float, vel: float = 0.5) -> np.ndarray:
    t = _t(dur + 0.6)
    out = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    env = np.minimum(t / 0.02, 1) * np.exp(-0.9 * t) * np.clip((dur + 0.6 - t) / 0.6, 0, 1)
    return vel * out * env * 0.3


# ---------- mixing ----------

class Track:
    def __init__(self, seconds: float):
        self.n = int(seconds * SR)
        self.l = np.zeros(self.n)
        self.r = np.zeros(self.n)

    def add(self, sound: np.ndarray, at: float, pan: float = 0.0) -> None:
        """Adds a sound at `at` seconds; the tail wraps to the start so the track loops seamlessly."""
        start = int(at * SR) % self.n
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        pos = 0
        while pos < len(sound):
            at_i = (start + pos) % self.n
            chunk = min(len(sound) - pos, self.n - at_i)
            self.l[at_i:at_i + chunk] += sound[pos:pos + chunk] * gl
            self.r[at_i:at_i + chunk] += sound[pos:pos + chunk] * gr
            pos += chunk

    def reverb(self, mix: float, seconds: float, seed: int) -> None:
        rng = np.random.default_rng(seed)
        t = _t(seconds)
        for ch in ("l", "r"):
            ir = rng.standard_normal(len(t)) * np.exp(-6.9 * t / seconds)
            ir[: int(0.012 * SR)] = 0  # pre-delay
            ir /= np.sqrt(np.sum(ir ** 2))
            dry = getattr(self, ch)
            size = self.n  # circular convolution keeps the loop seamless
            wet = np.fft.irfft(np.fft.rfft(dry, size) * np.fft.rfft(ir, size), size)
            setattr(self, ch, dry * (1 - mix) + wet * mix)

    def master(self) -> np.ndarray:
        st = np.stack([self.l, self.r], axis=1)
        st = np.tanh(st * 1.4) / 1.4  # gentle soft clip
        peak = np.max(np.abs(st))
        return st / peak * 0.8 if peak > 0 else st


# ---------- composition helpers ----------

def chord_notes(root: str, quality: str, octave: int) -> list[int]:
    shapes = {"maj": [0, 4, 7], "min": [0, 3, 7], "maj7": [0, 4, 7, 11], "min7": [0, 3, 7, 10],
              "dom7": [0, 4, 7, 10], "sus2": [0, 2, 7], "add9": [0, 4, 7, 14]}
    base = midi(root, octave)
    return [base + i for i in shapes[quality]]


def melody(rng: np.random.Generator, scale: list[int], chords: list[list[int]], beats_per_bar: int,
           rhythm: list[list[float]], low: int, high: int) -> list[tuple[float, float, int]]:
    """A stepwise melody that lands on chord tones on strong beats. Returns (beat, length, midi)."""
    pool = sorted({n for n in range(low, high + 1) if n % 12 in {s % 12 for s in scale}})
    notes = []
    current = pool[len(pool) // 2]
    for bar, chord in enumerate(chords):
        pattern = rhythm[bar % len(rhythm)]
        beat = 0.0
        tones = {c % 12 for c in chord}
        for i, length in enumerate(pattern):
            strong = beat == 0 or (beats_per_bar == 4 and beat == 2)
            if strong:
                options = [n for n in pool if n % 12 in tones and abs(n - current) <= 5] or \
                          [n for n in pool if n % 12 in tones]
            else:
                pos = pool.index(min(pool, key=lambda n: abs(n - current)))
                options = [pool[j] for j in (pos - 2, pos - 1, pos + 1, pos + 2) if 0 <= j < len(pool)]
            current = int(rng.choice(options))
            notes.append((bar * beats_per_bar + beat, length, current))
            beat += length
    return notes


def phrase_form(a: list, b: list, bars_a: int, beats: int) -> list:
    """A A B A: repeats phrase A so the tune is memorable."""
    shift = lambda ph, by: [(s + by * beats, l, n) for s, l, n in ph]
    return a + shift(a, bars_a) + shift(b, 2 * bars_a) + shift(a, 3 * bars_a)


def compose(name: str, *, seed: int, bpm: float, key_scale: list[int], progression: list[tuple[str, str]],
            lead, lead_oct: tuple[int, int], rhythm_a, rhythm_b, comp: str, pad_on: bool, bass_on: bool,
            extra=None, reverb=(0.3, 2.8), repeats: int = 2) -> np.ndarray:
    rng = np.random.default_rng(seed)
    beat = 60 / bpm
    bars = len(progression)
    beats_per_bar = 4
    chords = [chord_notes(r, q, 3) for r, q in progression]
    total_bars = bars * 4 * repeats
    track = Track(total_bars * beats_per_bar * beat)

    lo, hi = midi("C", lead_oct[0]), midi("C", lead_oct[1])
    part_a = melody(rng, key_scale, chords, beats_per_bar, rhythm_a, lo, hi)
    part_b = melody(rng, key_scale, chords[2:] + chords[:2], beats_per_bar, rhythm_b, lo + 2, hi + 2)
    tune = phrase_form(part_a, part_b, bars, beats_per_bar)
    section = bars * 4 * beats_per_bar

    for rep in range(repeats):
        off = rep * section
        for s, length, n in tune:
            vel = 0.55 + 0.15 * rng.random()
            track.add(lead(hz(n), length * beat * 0.95, vel),
                      (off + s) * beat, pan=0.15)
        for k in range(bars * 4):
            notes = chords[k % bars]
            t0 = (off + k * beats_per_bar) * beat
            if comp == "arp":
                order = notes + [notes[1] + 12, notes[2] + 12, notes[1] + 12]
                for i, n in enumerate(order[:8]):
                    track.add(piano(hz(n), beat * 0.5, 0.32), t0 + i * beat * 0.5, pan=-0.3)
            elif comp == "block":
                for i in (0, 2):
                    for j, n in enumerate(notes):
                        track.add(piano(hz(n), beat * 1.8, 0.28), t0 + i * beat + j * 0.012, pan=-0.25)
            elif comp == "waltz-ish":
                track.add(piano(hz(notes[0] - 12), beat * 2, 0.35), t0, pan=-0.2)
                for i in (1, 2, 3):
                    for n in notes[1:]:
                        track.add(piano(hz(n), beat * 0.9, 0.2), t0 + i * beat, pan=-0.3)
            if pad_on:
                for n in notes:
                    track.add(pad(hz(n + 12), beats_per_bar * beat), t0, pan=rng.uniform(-0.5, 0.5))
            if bass_on:
                track.add(soft_bass(hz(notes[0] - 12), beat * 3.5), t0, pan=0)
            if extra:
                extra(track, t0, beat, notes, rng)
    track.reverb(*reverb, seed=seed)
    return track.master()


# ---------- extras ----------

def fireplace(track: Track, t0: float, beat: float, notes, rng) -> None:
    """Soft crackles: short filtered noise pops."""
    for _ in range(int(rng.integers(3, 8))):
        length = int(rng.uniform(0.004, 0.02) * SR)
        pop = rng.standard_normal(length) * np.exp(-np.linspace(0, 6, length)) * rng.uniform(0.02, 0.06)
        pop = np.convolve(pop, np.ones(6) / 6, mode="same")
        track.add(pop, t0 + rng.uniform(0, 4 * beat), pan=rng.uniform(-0.7, 0.7))


def sleigh(track: Track, t0: float, beat: float, notes, rng) -> None:
    """A light shaker on the off-beats, made of high noise bursts."""
    for i in range(8):
        length = int(0.06 * SR)
        n = rng.standard_normal(length)
        n = n - np.convolve(n, np.ones(4) / 4, mode="same")  # crude high-pass
        burst = n * np.exp(-np.linspace(0, 8, length)) * (0.05 if i % 2 else 0.025)
        track.add(burst, t0 + i * beat * 0.5, pan=0.4)


def twinkle(track: Track, t0: float, beat: float, notes, rng) -> None:
    if rng.random() < 0.6:
        n = notes[int(rng.integers(0, len(notes)))] + 36
        track.add(bell(hz(n), beat, 0.25), t0 + beat * float(rng.choice([1.5, 2.5, 3.5])), pan=rng.uniform(-0.8, 0.8))


# ---------- the five tracks ----------

def major(root: str) -> list[int]:
    return [NOTE[root] + i for i in (0, 2, 4, 5, 7, 9, 11)]


def minor(root: str) -> list[int]:
    return [NOTE[root] + i for i in (0, 2, 3, 5, 7, 8, 10)]


TRACKS = {
    "everwish_theme": dict(
        seed=11, bpm=84, key_scale=major("C"),
        progression=[("C", "add9"), ("A", "min7"), ("F", "maj7"), ("G", "sus2")],
        lead=bell, lead_oct=(5, 6), rhythm_a=[[1, 1, 2], [1.5, 0.5, 2], [1, 1, 1, 1], [3, 1]],
        rhythm_b=[[2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 2], [4]], comp="arp", pad_on=True, bass_on=True,
        extra=twinkle, reverb=(0.32, 3.0)),
    "winter_night": dict(
        seed=23, bpm=64, key_scale=minor("A"),
        progression=[("A", "min7"), ("F", "maj7"), ("C", "add9"), ("G", "sus2")],
        lead=bell, lead_oct=(5, 6), rhythm_a=[[2, 2], [3, 1], [2, 1, 1], [4]],
        rhythm_b=[[1, 1, 2], [4], [2, 2], [4]], comp="none", pad_on=True, bass_on=True,
        extra=twinkle, reverb=(0.45, 4.0)),
    "cozy_fireplace": dict(
        seed=37, bpm=74, key_scale=major("F"),
        progression=[("F", "maj7"), ("D", "min7"), ("G", "min7"), ("C", "dom7")],
        lead=piano, lead_oct=(4, 5), rhythm_a=[[1.5, 0.5, 1, 1], [2, 2], [1, 0.5, 0.5, 2], [3, 1]],
        rhythm_b=[[1, 1, 1, 1], [2, 1, 1], [1.5, 0.5, 2], [4]], comp="block", pad_on=False, bass_on=True,
        extra=fireplace, reverb=(0.22, 2.0)),
    "magical_christmas": dict(
        seed=53, bpm=104, key_scale=major("D"),
        progression=[("D", "maj"), ("B", "min"), ("G", "maj"), ("A", "dom7")],
        lead=music_box, lead_oct=(5, 6), rhythm_a=[[1, 1, 1, 1], [0.5, 0.5, 1, 2], [1, 1, 2], [2, 2]],
        rhythm_b=[[0.5, 0.5, 0.5, 0.5, 2], [1, 1, 2], [1, 1, 1, 1], [4]], comp="arp", pad_on=True, bass_on=True,
        extra=sleigh, reverb=(0.3, 2.6)),
    "soft_piano_wish": dict(
        seed=71, bpm=68, key_scale=major("G"),
        progression=[("G", "add9"), ("E", "min7"), ("C", "maj7"), ("D", "sus2")],
        lead=piano, lead_oct=(4, 5), rhythm_a=[[2, 1, 1], [3, 1], [1, 1, 2], [4]],
        rhythm_b=[[1, 1, 1, 1], [2, 2], [1.5, 0.5, 2], [4]], comp="waltz-ish", pad_on=False, bass_on=False,
        reverb=(0.35, 3.2)),
}


def write_wav(path: str, stereo: np.ndarray) -> None:
    data = (np.clip(stereo, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[1:])
    with tempfile.TemporaryDirectory() as tmp:
        for name, spec in TRACKS.items():
            if only and name not in only:
                continue
            audio = compose(name, **spec)
            wav = os.path.join(tmp, f"{name}.wav")
            write_wav(wav, audio)
            meta = ["-metadata", f"title={name.replace('_', ' ').title()}", "-metadata", "artist=Everwish"]
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-af", LOUDNESS, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "112k",
                            *meta, os.path.join(OUT, f"{name}.mp3")], check=True)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-af", LOUDNESS, "-ar", "44100", "-c:a", "libvorbis", "-q:a", "3",
                            *meta, os.path.join(OUT, f"{name}.ogg")], check=True)
            print(f"{name}: {len(audio) / SR:.1f}s")


if __name__ == "__main__":
    main()
