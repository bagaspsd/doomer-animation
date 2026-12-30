#!/usr/bin/env python3
"""Synthesize every line of config/dialogue.json with Piper TTS + ffmpeg character FX.
Output: assets/voice/<id>.wav (44.1k mono) + assets/voice/manifest.json (with 60fps envelope)."""
import json, subprocess, sys, wave, os
from pathlib import Path
import numpy as np, soundfile as sf
from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parent.parent
VOICES = ROOT / "assets/voices"; OUT = ROOT / "assets/voice"; TMP = ROOT / "out/_tts_tmp"
SR = 44100

def pitch(f):  # pitch shift keeping tempo
    return f"asetrate={int(22050*f)},aresample={SR},atempo={1/f:.4f}"

# per speaker: base piper voice + length_scale + ffmpeg chain (applied on 22.05k raw)
SPK = {
 "HOOK": dict(model="en_US-amy-medium", ls=0.95, fx=f"{pitch(1.0)},highpass=f=180,lowpass=f=6500,acompressor=threshold=-20dB:ratio=3"),
 "ID":   dict(model="en_US-kusal-medium", ls=0.92, fx=f"{pitch(1.22)},equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-18dB:ratio=3:makeup=2"),
 "NL":   dict(model="en_GB-alan-medium", ls=1.0, fx=f"{pitch(1.0)},equalizer=f=250:t=q:w=1:g=-3,equalizer=f=4500:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=3"),
 "PT":   dict(model="en_US-ryan-high", ls=1.05, fx=f"{pitch(0.80)},equalizer=f=120:t=q:w=1:g=4,acompressor=threshold=-18dB:ratio=4:makeup=2"),
 "JP":   dict(model="en_US-lessac-medium", ls=0.95, fx=f"{pitch(1.06)},equalizer=f=5000:t=q:w=1:g=3,equalizer=f=300:t=q:w=1:g=-2,acompressor=threshold=-20dB:ratio=3"),
 "NAR":  dict(model="en_US-joe-medium", ls=1.08, fx=f"{pitch(0.78)},equalizer=f=100:t=q:w=1:g=5,acompressor=threshold=-18dB:ratio=4:makeup=3,aecho=0.8:0.55:70|140:0.28|0.16"),
 "MY":   dict(model="en_US-hfc_male-medium", ls=0.97, fx=f"{pitch(1.10)},equalizer=f=2500:t=q:w=1:g=2,acompressor=threshold=-20dB:ratio=3"),
 "SG":   dict(model="en_GB-alba-medium", ls=0.9, fx=f"{pitch(1.28)},highpass=f=250,lowpass=f=6500,equalizer=f=3500:t=q:w=1:g=2,acompressor=threshold=-20dB:ratio=3"),
}
SHOUT_FX = "acompressor=threshold=-24dB:ratio=6:attack=2:release=40:makeup=5,asoftclip=type=tanh:threshold=0.55,equalizer=f=2500:t=q:w=1:g=4,volume=1.3"

_cache = {}
def synth(model, text, ls, path):
    if model not in _cache:
        _cache[model] = PiperVoice.load(str(VOICES / f"{model}.onnx"))
    v = _cache[model]
    chunks = list(v.synthesize(text, syn_config=SynthesisConfig(length_scale=ls)))
    a = np.concatenate([c.audio_float_array for c in chunks])
    sf.write(path, a, chunks[0].sample_rate)

def ff(inp, outp, af):
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",str(inp),"-af",af,"-ar",str(SR),"-ac","1",str(outp)], check=True)

TRIM = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse"

def process(line):
    spk = line["spk"]; cfg = SPK[spk]; shout = line.get("style") in ("battle_cry","shout")
    ls = cfg["ls"] * (1.35 if shout else 1.0)
    fx = cfg["fx"] + ("," + SHOUT_FX if shout else "")
    raw = TMP / f"{line['id']}_raw.wav"; proc = TMP / f"{line['id']}_p.wav"
    out = OUT / f"{line['id']}.wav"
    tempo = 1.0
    for attempt in range(6):
        synth(cfg["model"], line["text"], ls, raw)
        chain = fx + "," + TRIM + ",afade=t=in:d=0.004,areverse,afade=t=in:d=0.02,areverse"
        ff(raw, proc, chain)
        d = sf.info(proc).duration
        if d <= line["max_dur"] - 0.02: break
        need = d / (line["max_dur"] - 0.05)
        if need <= 1.35:
            tempo = need; break
        ls *= 0.85   # re-synthesize faster instead of cutting words
    if tempo > 1.001:
        ff(proc, TMP / "t.wav", f"atempo={tempo:.4f}"); os.replace(TMP / "t.wav", proc)
    # loudness normalise: peak-safe, shouts louder
    a, _ = sf.read(proc); a = a.astype(np.float64)
    target_rms = 0.20 if shout else 0.13
    rms = np.sqrt(np.mean(a**2) + 1e-12); a *= target_rms / rms
    pk = np.abs(a).max()
    if pk > 0.89: a *= 0.89 / pk
    sf.write(out, a, SR, subtype="PCM_16")
    return a, tempo, ls

def envelope(a, fps=60):
    hop = SR // fps; n = len(a) // hop + 1
    env = np.array([np.sqrt(np.mean(a[i*hop:(i+1)*hop+hop//2]**2)) if len(a[i*hop:(i+1)*hop+hop//2]) else 0 for i in range(n)])
    env = env / (env.max() + 1e-9)
    return [round(float(x), 3) for x in env]

def main():
    OUT.mkdir(parents=True, exist_ok=True); TMP.mkdir(parents=True, exist_ok=True)
    dlg = json.load(open(ROOT / "config/dialogue.json"))
    man = []
    for line in dlg["lines"]:
        a, tempo, ls = process(line)
        dur = len(a) / SR
        ok = dur <= line["max_dur"] + 1e-6
        print(f"{line['id']:3} {line['spk']:4} dur={dur:.2f}/{line['max_dur']} tempo={tempo:.2f} ls={ls:.2f} {'OK' if ok else 'OVER!'}")
        man.append(dict(id=line["id"], spk=line["spk"], t=line["t"], dur=round(dur,4), file=f"assets/voice/{line['id']}.wav",
                        style=line.get("style"), voice=SPK[line["spk"]]["model"], envelope=envelope(a)))
    json.dump(man, open(OUT / "manifest.json", "w"), indent=1)
if __name__ == "__main__": main()
