#!/usr/bin/env python3
"""
shot_path.py - approximate WORLD-SPACE camera path of a move from the image-space layer motion.

    python3 shot_path.py items.json --lens lens_dir --series series_dir --out path.json

items.json = [{"id":"R3","video":"railroads","t0":13.9,"t1":17.3,"head_px_1080":300,"shot_series":"shots_railroads_series.npz","lens":"lens_railroads.json","shot":3}, ...]
Method (pinhole camera, subject plane at distance Z0, a head of known size D):
  f_px   focal length in 1080x1920 px, from shot_lens.py (shot median, else the video median).
  Z0     = f_px * D / d0       subject distance at the start (D = assumed head diameter, default 0.45 m, d0 = head diameter in px at the start).
  s      = exp(sum of the CENTRE-layer ln-scale over the move)   -> subject image size grows by s
  dolly  = Z0 * (1/s - 1)      (negative = camera moves towards the subject)  [exact for pure dolly; a zoom would give s with dolly = 0]
  truck  = -sum(tx_centre) * Z_mean / f_px     (camera moves opposite to the content shift of the subject plane), metres, + = camera moves RIGHT
  crane  = +sum(ty_centre) * Z_mean / f_px     (+ = camera moves UP)
  orbit  = (sum(tx_top) - sum(tx_centre)) / f_px   radians: the far layer (top band) shifts relative to the subject by theta when the camera
           arcs by theta around it (far plane at infinity);  tilt-only camera rotation shifts all layers equally and gives 0.
  tilt   = sum(ty_top) / f_px  (camera pitch change, deg, + = camera tilts UP) [far layer]
Uncertainty: D +-30 % (scales every metre value), f +-20 %, tracker +-60 px of 1080: the printed 'err_m' propagates these.
"""
import argparse, json, math, os
import numpy as np

def load_series(path):
    z = np.load(path)
    return {k: z[k] for k in z.files}

def vfov_mm(f_px, h=1920):
    v = 2 * math.degrees(math.atan(h / (2 * f_px)))
    return v, 18.0 / math.tan(math.radians(v / 2))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('items'); ap.add_argument('--base', default='.'); ap.add_argument('--out'); ap.add_argument('--head-m', type=float, default=0.45)
    a = ap.parse_args()
    items = json.load(open(a.items)); out = []
    for it in items:
        ser = load_series(os.path.join(a.base, it['shot_series']))
        lens = json.load(open(os.path.join(a.base, it['lens'])))
        L = next((l for l in lens if l['index'] == it.get('shot') and l.get('f_px_1920')), None)
        fs = [l['f_px_1920'] for l in lens if l.get('f_px_1920')]
        f = L['f_px_1920'] if L else (float(np.median(fs)) if fs else 1500.0)
        f_src = 'shot' if L else ('video median' if fs else 'default 1500')
        i0 = int(it['t0'] * 30); i1 = int(it['t1'] * 30)
        sl = lambda k: ser[k][i0:i1]
        s = math.exp(float(sl('fg_ls').sum()))
        d0 = it['head_px_1080']
        Z0 = f * a.head_m / d0
        Zm = Z0 * 0.5 * (1 + 1 / s)
        dolly = Z0 * (1 / s - 1)
        truck = -float(sl('fg_tx').sum()) * Zm / f
        crane = float(sl('fg_ty').sum()) * Zm / f
        orbit = math.degrees((float(sl('top_tx').sum()) - float(sl('fg_tx').sum())) / f)
        tilt = math.degrees(float(sl('top_ty').sum()) / f)
        v, mm = vfov_mm(f)
        rel = math.sqrt(0.3 ** 2 + 0.2 ** 2)
        out.append(dict(id=it['id'], video=it['video'], t0=it['t0'], t1=it['t1'], f_px=round(f), f_source=f_src, vfov_deg=round(v, 1), mm_equiv=round(mm, 1),
                        head_px=d0, Z0_m=round(Z0, 2), subject_scale=round(s, 3), dolly_m=round(dolly, 2), truck_m=round(truck, 2), crane_m=round(crane, 2),
                        orbit_deg=round(orbit, 1), tilt_deg=round(tilt, 1), err_m_approx=round(abs(Z0) * rel, 2)))
        print(out[-1])
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)

if __name__ == '__main__':
    main()
