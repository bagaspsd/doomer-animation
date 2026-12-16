#!/usr/bin/env python3
"""QA judge: score a candidate clip against the measured distribution of the 5 reference shorts.

  score.py clip.mp4 [--audio mix.wav] [--voice voice_only.wav --bed bed.wav | --stems DIR] [--words words.json]
                    [--out DIR] [--spec teardown/reference_spec.json] [--no-sheet] [--cache FILE.pkl]

 --audio   audio to judge (default: the audio track of clip.mp4)
 --voice   isolated voice (wav).  With --voice alone, bed = mix - g*voice (g fitted).
 --stems   dir containing voice_only.wav + bgm.wav [+ sfx_only.wav]  (what scripts/ mix produces; bed = bgm+sfx)
 --words   words.json ([{w,s,e},..]) for cuts-on-word and wpm
 --out     writes score.json, report.md, sheet.png into DIR  (default: ./qa_out)
 --test-clip   5-10 s clips: skip metrics that need a whole film (wpm etc. still computed; verdict marks 'clip' mode)

Table: ours | reference min..max | status.  PASS inside the reference range (+40 % of its span), WARN inside +100 %, else FAIL.
Verdict: weighted (tier A x2, tier B x1) score and the number of tier-A FAILs.   exit code 0 PASS / 1 WARN / 2 FAIL.
"""
import sys, os, json, argparse, subprocess, tempfile
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import qa_profile as pf, audiometrics as am, vidmetrics as vm

DEFAULT_SPEC = os.path.join(HERE, '..', '..', 'teardown', 'reference_spec.json')
THUMBS = os.path.join(HERE, '..', '..', 'teardown')
VERDICT_PASS, VERDICT_WARN = 80, 60          # weighted score thresholds (see QA.md for calibration)


def status(v, b):
    if v is None or b is None: return 'N/A'
    if b['pass_lo'] <= v <= b['pass_hi']: return 'PASS'
    if b['warn_lo'] <= v <= b['warn_hi']: return 'WARN'
    return 'FAIL'


def judge(P, spec, only_audio=True, bands_override=None):
    rows = []
    for m, info in spec['metrics'].items():
        b = (bands_override or {}).get(m, info['band'])
        v = P.get(m)
        s = status(v, b)
        rows.append(dict(metric=m, group=info['group'], tier=info['tier'], unit=info['unit'], value=v, band=b, status=s, desc=info['desc']))
    return rows


def summarise(rows):
    w = {'A': 2.0, 'B': 1.0}
    sc = {'PASS': 1.0, 'WARN': 0.5, 'FAIL': 0.0}
    meas = [r for r in rows if r['status'] != 'N/A']
    tot = sum(w[r['tier']] for r in meas)
    score = 100 * sum(w[r['tier']] * sc[r['status']] for r in meas) / max(tot, 1e-9)
    fa = sum(1 for r in meas if r['tier'] == 'A' and r['status'] == 'FAIL')
    wa = sum(1 for r in meas if r['tier'] == 'A' and r['status'] == 'WARN')
    if score >= VERDICT_PASS and fa <= 1: v = 'PASS'
    elif score >= VERDICT_WARN and fa <= 3: v = 'WARN'
    else: v = 'FAIL'
    groups = {}
    for g in sorted({r['group'] for r in meas}):
        gr = [r for r in meas if r['group'] == g]
        gt = sum(w[r['tier']] for r in gr)
        groups[g] = 100 * sum(w[r['tier']] * sc[r['status']] for r in gr) / gt
    return dict(score=score, tierA_fail=fa, tierA_warn=wa, verdict=v, n_measured=len(meas), n_na=len(rows) - len(meas), groups=groups)


def fmt(v, unit):
    if v is None: return '-'
    a = abs(v)
    return f'{v:.0f}' if a >= 100 else f'{v:.1f}' if a >= 10 else f'{v:.3f}' if a < 1 else f'{v:.2f}'


def table(rows):
    out = []
    out.append(f"{'metric':<22}{'grp':<9}{'T':<2}{'ours':>9}  {'reference range (pass band)':<30}{'':<5}status")
    out.append('-' * 88)
    for r in sorted(rows, key=lambda r: (r['group'], r['metric'])):
        b = r['band']
        rng = f"{fmt(b['min'], r['unit'])} .. {fmt(b['max'], r['unit'])}" if b else '-'
        pb = f"({fmt(b['pass_lo'], '')} .. {fmt(b['pass_hi'], '')})" if b else ''
        out.append(f"{r['metric']:<22}{r['group']:<9}{r['tier']:<2}{fmt(r['value'], r['unit']):>9}  {rng:<18}{pb:<20}{r['status']}  {r['unit']}")
    return '\n'.join(out)


def make_sheet(path, r, spec_dir, out_png, rows=None, n=8):
    D = np.load(os.path.join(spec_dir, 'ref_descriptors.npz'))
    descs, names = D['D'], [str(x) for x in D['names']]
    dur = r['meta']['duration']
    ts = np.linspace(0.04 * dur, 0.96 * dur, n)
    cap = cv2.VideoCapture(path)
    tiles = []
    import importlib
    br = importlib.import_module('build_reference')
    for t in ts:
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, f = cap.read()
        if not ok: continue
        f = cv2.resize(f, (135, 240), interpolation=cv2.INTER_AREA)
        d = br.descriptor(f)
        j = int(np.argmin(((descs - d) ** 2).sum(1)))
        ref = cv2.imread(os.path.join(spec_dir, 'ref_thumbs', names[j] + '.jpg'))
        a = f.copy(); b = ref.copy()
        cv2.putText(a, f'OURS {t:.1f}s', (3, 14), cv2.FONT_HERSHEY_SIMPLEX, .4, (0, 255, 255), 1, cv2.LINE_AA)
        cv2.putText(b, names[j], (3, 14), cv2.FONT_HERSHEY_SIMPLEX, .4, (0, 255, 0), 1, cv2.LINE_AA)
        tiles.append(np.hstack([a, np.zeros((240, 4, 3), np.uint8) + 255, b]))
    per = 4
    rws = []
    for i in range(0, len(tiles), per):
        row = tiles[i:i + per]
        while len(row) < per: row.append(np.zeros_like(tiles[0]))
        rws.append(np.hstack([np.hstack([t, np.zeros((240, 10, 3), np.uint8)]) for t in row]))
    sheet = np.vstack(rws)
    # bottom strip: per-metric group scores
    cv2.imwrite(out_png, sheet)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('clip'); ap.add_argument('--audio'); ap.add_argument('--voice'); ap.add_argument('--bed'); ap.add_argument('--stems')
    ap.add_argument('--words'); ap.add_argument('--out', default='qa_out'); ap.add_argument('--spec', default=DEFAULT_SPEC)
    ap.add_argument('--no-sheet', action='store_true'); ap.add_argument('--cache'); ap.add_argument('--no-audio', action='store_true'); ap.add_argument('--loo', help='leave this reference id out of the bands (calibration)')
    a = ap.parse_args()
    spec = json.load(open(a.spec))
    os.makedirs(a.out, exist_ok=True)
    words = None
    if a.words:
        w = json.load(open(a.words)); words = [(x['s'], x['e']) for x in w]
    P, r = pf.video_profile(a.clip, words=words, progress=True, cache=a.cache)
    if not a.no_audio:
        mix = a.audio or a.clip
        voice, bed = a.voice, a.bed
        tmp = None
        if a.stems:
            voice = os.path.join(a.stems, 'voice_only.wav')
            parts = [os.path.join(a.stems, f) for f in ('bgm.wav', 'sfx_only.wav') if os.path.exists(os.path.join(a.stems, f))]
            tmp = tempfile.mktemp(suffix='.wav')
            cmd = ['ffmpeg', '-v', 'error', '-y'] + sum([['-i', p] for p in parts], []) + \
                  ['-filter_complex', f'amix=inputs={len(parts)}:normalize=0', tmp]
            subprocess.run(cmd, check=True); bed = tmp
        A = am.analyse_audio(mix, voice, bed, P['_cuts'])
        A.pop('onsets', None)
        P.update({k: v for k, v in A.items() if v is not None})
    bo = None
    if a.loo:
        import build_reference as br
        bo = {m: br.bands([v for k, v in i['values'].items() if k != a.loo]) for m, i in spec['metrics'].items()}
    rows = judge(P, spec, bands_override=bo)
    short = P['_duration'] < 20
    if short:      # rate statistics of a 5-10 s clip are noisy: pacing/audio-rate metrics count as tier B
        for r_ in rows:
            if r_['metric'] in ('cuts_per_min', 'shot_median_s', 'hits_per_min', 'bed_under_voice_db', 'lra', 'first_cut_s'):
                r_['tier'] = 'B'
        print('NOTE: clip < 20 s -> pacing/rate metrics are indicative only (demoted to tier B).')
    S = summarise(rows)
    txt = table(rows)
    head = f"\nQA verdict: {S['verdict']}   weighted score {S['score']:.0f}/100   tier-A FAIL {S['tierA_fail']}  tier-A WARN {S['tierA_warn']}   ({S['n_measured']} metrics, {S['n_na']} n/a)\n" \
           f"group scores: " + '  '.join(f'{g} {v:.0f}' for g, v in S['groups'].items())
    print(txt); print(head)
    fails = [r for r in rows if r['status'] == 'FAIL' and r['tier'] == 'A']
    if fails:
        print('\nTier-A FAILs (fix these first):')
        for f_ in fails:
            b = f_['band']; d = 'too low' if f_['value'] < b['pass_lo'] else 'too high'
            print(f"  - {f_['metric']}: {fmt(f_['value'], '')} {d} (refs {fmt(b['min'], '')}..{fmt(b['max'], '')}) :: {f_['desc']}")
    json.dump(dict(profile={k: v for k, v in P.items() if not k.startswith('_')}, cuts=P['_cuts'], rows=rows, summary=S),
              open(os.path.join(a.out, 'score.json'), 'w'), indent=1, default=float)
    with open(os.path.join(a.out, 'report.md'), 'w') as fh:
        fh.write(f'# QA report: {a.clip}\n\n```\n{txt}\n```\n{head}\n')
    import plot
    plot.plot(rows, os.path.join(a.out, 'metrics.png'), f"{os.path.basename(a.clip)}: {S['verdict']} {S['score']:.0f}/100 (bar=reference range, light=pass band, dot=ours)")
    if not a.no_sheet and os.path.exists(os.path.join(THUMBS, 'ref_descriptors.npz')):
        make_sheet(a.clip, r, THUMBS, os.path.join(a.out, 'sheet.png'), rows)
        print('sheet:', os.path.join(a.out, 'sheet.png'))
    sys.exit({'PASS': 0, 'WARN': 1, 'FAIL': 2}[S['verdict']])


if __name__ == '__main__':
    main()
