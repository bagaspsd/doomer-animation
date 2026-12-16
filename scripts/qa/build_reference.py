"""Build teardown/reference_spec.json (+ ref_thumbs/ and ref_descriptors.npz for the side-by-side sheet) from the 5 reference videos.
  python build_reference.py [--cache DIR] [--out teardown/]
Needs the raw pickles from run_videos.py (done automatically if missing) and the demucs stems / transcripts that reverse-video's
measure.py leaves in /home/user/ws/ref5/<id>/work/cache.
"""
import sys, os, json, pickle, argparse
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import qa_profile as pf, audiometrics as am, vidmetrics as vm

REFS = ['jar', 'japan', 'cashier', 'tickets', 'memory']
ROOT = '/home/user/ws/ref5'


def ref_words(k):
    p = f'{ROOT}/{k}/work/cache/transcript.json'
    if not os.path.exists(p): return None
    d = json.load(open(p))
    return [(w['s'], w['e']) for s in d['segments'] for w in s.get('words', [])]


def ref_stems(k):
    d = f'{ROOT}/{k}/work/cache/stems/htdemucs/audio44'
    v, b = f'{d}/vocals.wav', f'{d}/no_vocals.wav'
    return (v, b) if os.path.exists(v) and os.path.exists(b) else (None, None)


def thumbs_and_desc(k, path, outdir):
    os.makedirs(f'{outdir}/ref_thumbs', exist_ok=True)
    D, names = [], []
    for i, f in enumerate(vm.frames(path, fps=1, w=135, h=240)):
        cv2.imwrite(f'{outdir}/ref_thumbs/{k}_{i:03d}.jpg', f, [cv2.IMWRITE_JPEG_QUALITY, 82])
        D.append(descriptor(f)); names.append(f'{k}_{i:03d}')
    return D, names


def descriptor(bgr):
    """colour layout (6x10 Lab) + saturation + edge density: for 'nearest reference frame' lookup"""
    sm = cv2.resize(bgr, (6, 10), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(sm, cv2.COLOR_BGR2LAB).astype(np.float32).ravel() / 255
    g = cv2.cvtColor(cv2.resize(bgr, (135, 240)), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    e = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))
    return np.concatenate([lab, [(e > .25).mean() * 4, g.std() * 2]]).astype(np.float32)


def bands(vals, pad_pass=0.40, pad_warn=0.60):
    v = np.array([x for x in vals if x is not None], float)
    if len(v) < 2: return None
    lo, hi, mu = v.min(), v.max(), v.mean()
    span = max(hi - lo, 0.08 * abs(mu), 1e-6)
    floor = 0.0 if lo >= 0 else -1e9          # non-negative quantities stay non-negative
    return dict(min=float(lo), max=float(hi), mean=float(mu), sd=float(v.std()),
                pass_lo=float(max(lo - pad_pass * span, floor)), pass_hi=float(hi + pad_pass * span),
                warn_lo=float(max(lo - (pad_pass + pad_warn) * span, floor)), warn_hi=float(hi + (pad_pass + pad_warn) * span))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=os.environ.get('QA_CACHE', '/home/user/ws/r8_qa/qa_cache'))
    ap.add_argument('--out', default=os.path.join(HERE, '..', '..', 'teardown'))
    ap.add_argument('--thumbs', action='store_true')
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True); os.makedirs(a.out, exist_ok=True)
    per = {}
    allD, allN = [], []
    for k in REFS:
        path = f'{ROOT}/{k}/work/video.mp4'
        P, r = pf.video_profile(path, words=ref_words(k), cache=f'{a.cache}/{k}.pkl')
        v, b = ref_stems(k)
        if v:
            A = am.analyse_audio(path, v, b, P['_cuts'])
            A.pop('onsets', None)
            P.update({kk: vv for kk, vv in A.items() if vv is not None})
        else:
            A = am.ebur128(path)
            P.update(A)
            P['audio_stems'] = False
        # frame-level pools for p10/p90 of distributions
        P['_frame_pools'] = {k2: [float(x) for x in np.percentile(r['still'][k2], [5, 25, 50, 75, 95])] for k2 in
                             ['luma_mean', 'sat_mean', 'edge_density', 'local_contrast', 'flat_frac', 'blur_frac', 'colour_entropy']}
        per[k] = P
        print('profiled', k, 'stems' if v else 'NO STEMS', flush=True)
        if a.thumbs:
            D, N = thumbs_and_desc(k, path, a.out); allD += D; allN += N
    if a.thumbs:
        np.savez(f'{a.out}/ref_descriptors.npz', D=np.array(allD), names=np.array(allN))
    spec = dict(version=1, refs=REFS, per_ref={k: {m: per[k].get(m) for m in per[k] if not m.startswith('_')} for k in per},
                ref_cuts={k: per[k]['_cuts'] for k in per}, frame_pools={k: per[k]['_frame_pools'] for k in per}, metrics={})
    for m, (g, tier, unit, desc) in pf.METRICS.items():
        vals = {k: per[k].get(m) for k in REFS}
        bd = bands(list(vals.values()))
        spec['metrics'][m] = dict(group=g, tier=tier, unit=unit, desc=desc, values=vals, band=bd)
    json.dump(spec, open(f'{a.out}/reference_spec.json', 'w'), indent=1)
    print('wrote', f'{a.out}/reference_spec.json')


if __name__ == '__main__':
    main()
