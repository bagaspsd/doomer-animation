#!/usr/bin/env python3
"""
Download audio from an official NCS YouTube URL with yt-dlp, find the hardest
beat drop, slice a crisp 62s (minimum 1-minute monetization-ready) build-up + drop climax segment into
assets/audio/music.mp3 with a 0.5s fade-out, and generate config/beats.json.
"""
import json
import os
import subprocess
import sys
import tempfile
import wave
import numpy as np

DEFAULT_URL = "https://www.youtube.com/watch?v=mtjOMC19gTw"
FULL_MP3 = "assets/audio/music_full.mp3"
CUT_MP3 = "assets/audio/music.mp3"
BEATS_JSON = "config/beats.json"
CLIP_DURATION = 62.0
BUILDUP_BEFORE_DROP = 26.0  # ~26s hook/rivals/comedy/power-up before beat drop

def ensure_download(url):
    os.makedirs("assets/audio", exist_ok=True)
    if os.path.exists(FULL_MP3):
        print(f"Using existing {FULL_MP3}")
        return
    print(f"Downloading audio from {url} ...")
    subprocess.run(
        [
            "yt-dlp",
            "-x",
            "--audio-format", "mp3",
            "--audio-quality", "0",
            "-o", "assets/audio/music_full.%(ext)s",
            url,
        ],
        check=True,
    )

def load_mono(path, sr=22050):
    fd, wav_path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-i", path, "-ac", "1", "-ar", str(sr), wav_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        with wave.open(wav_path, "rb") as wf:
            frames = wf.readframes(wf.getnframes())
            y = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            actual_sr = wf.getframerate()
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)
    return y, actual_sr

def find_best_segment(y, sr, clip_len=CLIP_DURATION, pre_drop=BUILDUP_BEFORE_DROP):
    duration = len(y) / sr
    hop = 512
    win_len = 1024
    n_frames = max(1, (len(y) - win_len) // hop)
    rms = np.array([
        np.sqrt(np.mean(y[i * hop:i * hop + win_len] ** 2) + 1e-12)
        for i in range(n_frames)
    ])
    times = np.arange(n_frames) * (hop / sr)
    win = int(2.0 * sr / hop)
    search_start = max(win, int(len(rms) * 0.12))
    search_end = min(len(rms) - win, int(len(rms) * 0.80))
    best_score, best_drop = -1.0, min(duration * 0.35, pre_drop)
    for i in range(search_start, max(search_start + 1, search_end)):
        before = float(np.mean(rms[i - win:i]))
        after = float(np.mean(rms[i:i + win]))
        score = after - before
        if score > best_score:
            best_score = score
            best_drop = float(times[i])

    start_t = max(0.0, best_drop - pre_drop)
    end_t = start_t + clip_len
    if end_t > duration:
        end_t = duration
        start_t = max(0.0, end_t - clip_len)
    return round(start_t, 2), round(end_t, 2), round(best_drop, 2)

def cut_mp3(start_t, end_t):
    dur = max(1.0, end_t - start_t)
    fade_start = max(0.0, dur - 0.5)
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-ss", f"{start_t:.2f}",
            "-t", f"{dur:.2f}",
            "-i", FULL_MP3,
            "-af", f"afade=t=out:st={fade_start:.2f}:d=0.50",
            "-codec:a", "libmp3lame",
            "-q:a", "2",
            CUT_MP3,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    print(f"Cut {CUT_MP3}: {start_t:.2f}s -> {end_t:.2f}s ({dur:.2f}s)")

def main():
    url = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_URL
    ensure_download(url)
    y, sr = load_mono(FULL_MP3)
    start_t, end_t, drop_t = find_best_segment(y, sr)
    print(f"Detected hardest drop in full track at {drop_t:.2f}s")
    cut_mp3(start_t, end_t)
    subprocess.run([sys.executable, "scripts/analyze_beats.py", CUT_MP3, BEATS_JSON], check=True)
    with open(BEATS_JSON, "r", encoding="utf-8") as f:
        beats = json.load(f)
    beats["source_url"] = url
    beats["cut_start_sec"] = start_t
    beats["cut_end_sec"] = end_t
    beats["original_drop_sec"] = drop_t
    with open(BEATS_JSON, "w", encoding="utf-8") as f:
        json.dump(beats, f, indent=2)
    print(f"Updated {BEATS_JSON} with cut metadata.")

if __name__ == "__main__":
    main()
