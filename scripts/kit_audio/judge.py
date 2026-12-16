"""kit_audio.judge - objective 'does it sound like what it claims' check using the free local CLAP model (evidence tool).

Run with the reverse-video venv (needs torch + transformers, model cached):
  /root/.claude/skills/reverse-video/.venv/bin/python -I -m kit_audio.judge sfx [out.json]   (cwd = scripts/)
It renders every SFX, asks CLAP which text prompt (from PROMPTS, one per effect) each clip is closest to among ALL prompts and reports
top-1 / top-3 hit rate plus the cosine similarity of the intended prompt.  CLAP is a proxy for human hearing, not a replacement.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit_audio import dsp, sfx  # noqa: E402

CLAP_ID = 'laion/larger_clap_general'

PROMPTS = {
    'whoosh_fast': 'a whoosh sound effect', 'whoosh_slow': 'a slow cinematic whoosh', 'whoosh_down': 'a falling whoosh',
    'swish': 'a fast swish sound', 'swipe': 'a swipe transition sound', 'whoosh_impact': 'a whoosh followed by a deep impact',
    'air_burst': 'a short burst of air', 'whoosh_pass': 'something fast passing by', 'riser': 'a riser building up tension',
    'downlifter': 'a falling downlifter sound', 'reverse_cymbal': 'a reverse cymbal swell', 'snare_roll': 'a snare drum roll',
    'heartbeat': 'a heartbeat getting faster', 'impact_boom': 'a deep cinematic boom impact', 'hit_punch': 'a punchy hit',
    'thud': 'a dull thud', 'braam': 'a cinematic brass braam', 'slam': 'a door slamming', 'cartoon_bonk': 'a cartoon bonk',
    'cartoon_clang': 'a metal pan clang', 'crunch': 'wood crunching and breaking', 'pop': 'a bubble pop', 'pop_soft': 'a soft pop',
    'cork_pop': 'a cork popping out of a bottle', 'ui_tick': 'a mouse click', 'key_clack': 'a keyboard key press',
    'ui_confirm': 'a success notification chime', 'ui_error': 'an error buzzer', 'ding': 'a bell ding',
    'ka_ching': 'a cash register ka-ching', 'camera_shutter': 'a camera shutter click', 'coin': 'a video game coin sound',
    'power_up': 'a video game power up', 'notification': 'a notification sound', 'bloop': 'a bloop sound',
    'sparkle': 'a magical sparkle chime', 'glitch': 'a digital glitch', 'boing': 'a cartoon boing spring',
    'slide_up': 'a slide whistle', 'slide_down': 'a slide whistle falling', 'sad_trombone': 'a sad trombone wah wah wah',
    'win_sting': 'a triumphant brass fanfare sting', 'record_scratch': 'a record scratch', 'tape_stop': 'a tape stopping',
    'zip_up': 'a cartoon zip sound', 'squeak': 'a rubber squeak', 'splat': 'a wet splat', 'honk': 'a clown horn honk',
    'drumroll': 'a drum roll', 'rimshot_sting': 'a rimshot ba dum tss', 'wah': 'a muted trombone wah wah', 'gulp': 'a cartoon gulp',
    'tiptoe': 'sneaky pizzicato strings', 'ship_horn': 'a ship horn', 'steam_whistle': 'a steam train whistle',
    'klaxon': 'an alarm siren', 'ship_bell': 'a ship bell ringing', 'engine_rumble': 'an engine idling', 'wheel_spin': 'a ratchet clicking',
    'water_splash': 'a big water splash', 'water_drip': 'a water drip', 'bubbles': 'bubbles underwater', 'waves': 'ocean waves',
    'underwater': 'muffled underwater ambience', 'gurgle': 'a gurgling sound of water', 'ice_crack': 'ice cracking',
    'shatter': 'glass shattering', 'ice_scrape': 'a scraping grinding sound', 'metal_groan': 'a metal creaking groan',
    'metal_clang': 'a metal clang', 'metal_screech': 'a metal screech', 'chain_rattle': 'a chain rattling', 'lock_clunk': 'a heavy latch clunk',
    'glass_clink': 'glasses clinking', 'wood_creak': 'a wood creak', 'rustle': 'cloth rustling', 'footstep': 'a footstep',
    'tumble': 'a box falling and tumbling', 'explosion': 'a big explosion', 'explosion_small': 'a small explosion',
    'fire_crackle': 'a crackling fire', 'steam_hiss': 'steam hissing', 'thunder': 'thunder rolling', 'wind': 'wind blowing',
    'zap': 'an electric zap', 'vhs_glitch': 'a vhs tape glitch', 'static_burst': 'radio static', 'crowd_gasp': 'a crowd gasping',
    'crowd_murmur': 'a crowd murmuring', 'crowd_cheer': 'a crowd cheering', 'applause': 'applause', 'seagull': 'a seagull crying',
    'yip': 'a dog barking', 'heartbeat_single': 'a heartbeat', 'tension_tick': 'a tense single plink', 'sniff': 'a sniff',
    'clock_tick': 'a clock ticking', 'coins_drop': 'coins dropping on a table', 'paper': 'paper rustling', 'stamp': 'a rubber stamp thump',
}


class Clap:
    def __init__(self):
        import torch
        from transformers import ClapModel, ClapProcessor
        self.torch = torch
        self.p = ClapProcessor.from_pretrained(CLAP_ID)
        self.m = ClapModel.from_pretrained(CLAP_ID).eval()

    def _t(self, x, attr):
        if hasattr(x, attr):
            return getattr(x, attr)
        if hasattr(x, 'pooler_output'):
            return x.pooler_output
        return x

    def text(self, labels):
        with self.torch.no_grad():
            t = self.p(text=list(labels), return_tensors='pt', padding=True)
            e = self._t(self.m.get_text_features(**t), 'text_embeds')
        return e / e.norm(dim=-1, keepdim=True)

    def audio(self, clips48):
        with self.torch.no_grad():
            try:
                a = self.p(audio=[c.astype(np.float32) for c in clips48], sampling_rate=48000, return_tensors='pt')
            except TypeError:
                a = self.p(audios=[c.astype(np.float32) for c in clips48], sampling_rate=48000, return_tensors='pt')
            e = self._t(self.m.get_audio_features(**a), 'audio_embeds')
        return e / e.norm(dim=-1, keepdim=True)


def to48(x):
    x = np.atleast_2d(x).mean(0)
    x = dsp.resample_to(x, dsp.SR, 48000)
    n = 48000 * 10
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))[:n] if False else np.tile(np.pad(x, (0, int(0.15 * 48000))), int(np.ceil(n / (len(x) + 7200))))[:n]
    return x[:n]


def judge_sfx(names=None, seed=1):
    names = names or [n for n in sfx.names() if n in PROMPTS]
    c = Clap()
    labels = sorted(set(PROMPTS[n] for n in names))
    T = c.text(labels)
    clips = [to48(sfx.make(n, seed)) for n in names]
    A = c.audio(clips)
    S = (A @ T.T).numpy()
    scale = float(c.m.logit_scale_a.exp().detach()) if hasattr(c.m, 'logit_scale_a') else 100.0
    res = {}
    top1 = top3 = 0
    for i, n in enumerate(names):
        j = labels.index(PROMPTS[n])
        order = np.argsort(-S[i])
        rank = int(np.where(order == j)[0][0]) + 1
        top1 += rank == 1
        top3 += rank <= 3
        res[n] = dict(prompt=PROMPTS[n], rank=rank, cos=round(float(S[i, j]), 3), best=labels[order[0]], best_cos=round(float(S[i, order[0]]), 3))
    return dict(n=len(names), top1=top1 / len(names), top3=top3 / len(names), items=res)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'sfx'
    out = sys.argv[2] if len(sys.argv) > 2 else None
    if what == 'sfx':
        r = judge_sfx()
        print(f"n={r['n']} top1={r['top1']:.2f} top3={r['top3']:.2f}")
        for n, v in sorted(r['items'].items(), key=lambda kv: -kv[1]['rank']):
            if v['rank'] > 1:
                print(f"  {n:18s} rank {v['rank']:3d} cos {v['cos']}  (heard as: {v['best']})")
        if out:
            Path(out).write_text(json.dumps(r, indent=1))
