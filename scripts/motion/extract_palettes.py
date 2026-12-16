#!/usr/bin/env python3
"""extract_palettes.py REF.mp4 NAME start:end[:label] ... -> merges into docs/motion/palettes.json
Per segment (seconds): 6 dominant colours (Lab k-means, weight), light/shadow hue (top/bottom 25% luma means), mean sat, mean luma."""
import sys, json, os, subprocess, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from look_metrics import lab_to_hex
out = os.path.join(os.path.dirname(__file__), '..', '..', 'docs', 'motion', 'palettes.json')
def frames(p, a, b, fps=3):
    W, H = 108, 192
    r = subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(b-a),'-i',p,'-vf',f'fps={fps},scale={W}:{H}','-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True).stdout
    return np.frombuffer(r, np.uint8).reshape(-1, H, W, 3)
def seg(p, a, b, k=6):
    fr = frames(p, a, b)
    if len(fr) == 0: return None
    px = fr.reshape(-1, 3)
    lab = cv2.cvtColor(px.reshape(-1, 1, 3), cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    lab[:, 0] *= 100 / 255; lab[:, 1:] -= 128
    sub = lab[::max(1, len(lab) // 40000)]
    _, lbl, cen = cv2.kmeans(sub, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 25, 0.5), 3, cv2.KMEANS_PP_CENTERS)
    w = np.bincount(lbl.ravel(), minlength=k) / len(lbl)
    pal = [dict(hex=lab_to_hex(cen[i]), lab=[round(float(x), 2) for x in cen[i]], w=round(float(w[i]), 3)) for i in np.argsort(-w)]
    g = cv2.cvtColor(px.reshape(-1, 1, 3), cv2.COLOR_BGR2GRAY).ravel()
    hsv = cv2.cvtColor(px.reshape(-1, 1, 3), cv2.COLOR_BGR2HSV).reshape(-1, 3)
    hi = px[g >= np.percentile(g, 75)].mean(0)[::-1]; lo = px[g <= np.percentile(g, 25)].mean(0)[::-1]
    hx = lambda c: '#%02x%02x%02x' % tuple(int(x) for x in c)
    return dict(palette=pal, light_hex=hx(hi), shadow_hex=hx(lo), sat_mean=round(float(hsv[:, 1].mean() / 255), 3), luma_mean=round(float(g.mean()), 1), t=[a, b])
if __name__ == '__main__':
    p, name = sys.argv[1], sys.argv[2]
    db = json.load(open(out)) if os.path.exists(out) else {}
    allpx = seg(p, 0, 1000, 12)
    db[name] = dict(palette=allpx['palette'], scenes={})
    for s in sys.argv[3:]:
        a, b, *lab = s.split(':'); r = seg(p, float(a), float(b))
        if r: db[name]['scenes'][lab[0] if lab else s] = r
    json.dump(db, open(out, 'w'), indent=1); print('wrote', out, name, len(db[name]['scenes']), 'scenes')
