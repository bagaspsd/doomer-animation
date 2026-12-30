#!/usr/bin/env python3
"""
Analyze user-supplied music (MP3/WAV) and emit beats.json with:
- duration
- bpm
- beat_times (seconds)
- impact_peaks (high-energy kick/snare/drop hits)
- drop_time (biggest low-frequency/energy jump suitable for Power-Up -> Fight)
"""
import json
import os
import subprocess
import sys
import tempfile
import wave
import numpy as np

def load_mono_wav(path, target_sr=22050):
    if path.lower().endswith(".wav"):
        wav_path = path
        cleanup = False
    else:
        fd, wav_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        cleanup = True
        subprocess.run(
            ["ffmpeg", "-y", "-i", path, "-ac", "1", "-ar", str(target_sr), wav_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
    try:
        with wave.open(wav_path, "rb") as wf:
            sr = wf.getframerate()
            frames = wf.readframes(wf.getnframes())
            audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    finally:
        if cleanup and os.path.exists(wav_path):
            os.remove(wav_path)
    return audio, sr

def analyze_with_librosa(path):
    import librosa
    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(np.atleast_1d(tempo)[0])
    beat_times = [round(float(t), 3) for t in librosa.frames_to_time(beat_frames, sr=sr)]

    hop = 512
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    peaks = librosa.util.peak_pick(onset_env, pre_max=3, post_max=3, pre_avg=5, post_avg=5, delta=0.5, wait=6)
    impact_peaks = [round(float(times[p]), 3) for p in peaks]

    # Estimate main drop (search between 20% and 65% of track for sharpest sustained energy jump)
    win = int(2.0 * sr / hop)
    start_idx = max(win, int(len(rms) * 0.20))
    end_idx = max(start_idx + 1, int(len(rms) * 0.65))
    best_score, best_idx = -1.0, start_idx
    for i in range(start_idx, end_idx):
        before = float(np.mean(rms[i - win:i]))
        after = float(np.mean(rms[i:min(len(rms), i + win)]))
        score = after - before
        if score > best_score:
            best_score, best_idx = score, i
    drop_time = round(float(times[best_idx]), 3)

    return {
        "source_file": os.path.basename(path),
        "duration": round(duration, 3),
        "bpm": round(bpm, 2),
        "drop_time": drop_time,
        "beat_times": beat_times,
        "impact_peaks": impact_peaks,
    }

def analyze_fallback(path):
    y, sr = load_mono_wav(path, 22050)
    duration = float(len(y) / sr)
    hop = 512
    frame_len = 1024
    n_frames = max(1, (len(y) - frame_len) // hop)
    rms = np.array([
        np.sqrt(np.mean(y[i * hop:i * hop + frame_len] ** 2) + 1e-12)
        for i in range(n_frames)
    ])
    times = np.arange(n_frames) * (hop / sr)
    diff = np.maximum(0.0, np.diff(rms, prepend=rms[0]))
    thresh = np.mean(diff) + 1.2 * np.std(diff)

    impact_peaks = []
    last_t = -1.0
    for t, val in zip(times, diff):
        if val > thresh and (t - last_t) >= 0.22:
            impact_peaks.append(round(float(t), 3))
            last_t = t

    intervals = np.diff(impact_peaks)
    valid = intervals[(intervals >= 0.30) & (intervals <= 0.85)]
    bpm = float(60.0 / np.median(valid)) if len(valid) > 0 else 120.0

    # Regularized beat grid starting near first strong peak
    step = 60.0 / bpm
    first_beat = impact_peaks[0] if impact_peaks else 0.0
    beat_times = [round(float(first_beat + k * step), 3) for k in range(int((duration - first_beat) / step) + 1)]

    win = int(2.0 * sr / hop)
    start_idx = max(win, int(len(rms) * 0.20))
    end_idx = max(start_idx + 1, int(len(rms) * 0.65))
    best_score, best_idx = -1.0, start_idx
    for i in range(start_idx, end_idx):
        before = float(np.mean(rms[i - win:i]))
        after = float(np.mean(rms[i:min(len(rms), i + win)]))
        score = after - before
        if score > best_score:
            best_score, best_idx = score, i
    drop_time = round(float(times[best_idx]), 3)

    return {
        "source_file": os.path.basename(path),
        "duration": round(duration, 3),
        "bpm": round(bpm, 2),
        "drop_time": drop_time,
        "beat_times": beat_times,
        "impact_peaks": impact_peaks,
    }

def main():
    if len(sys.argv) < 3:
        print("Usage: python3 analyze_beats.py <input_audio> <output_beats_json>")
        sys.exit(1)
    audio_path, out_path = sys.argv[1], sys.argv[2]
    try:
        data = analyze_with_librosa(audio_path)
    except Exception:
        data = analyze_fallback(audio_path)
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    print(f"Wrote {out_path}: bpm={data['bpm']}, drop_time={data['drop_time']}s, beats={len(data['beat_times'])}, peaks={len(data['impact_peaks'])}")

if __name__ == "__main__":
    main()
