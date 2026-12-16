"""Metric dot-plot: for every metric the reference range (bar, pass band lighter) and the candidate (marker; colour = status)."""
import numpy as np, cv2

COL = {'PASS': (80, 190, 80), 'WARN': (40, 180, 240), 'FAIL': (60, 60, 230), 'N/A': (150, 150, 150)}

def plot(rows, out_png, title=''):
    rows = [r for r in rows if r['band'] and r['value'] is not None]
    rows.sort(key=lambda r: (r['tier'] != 'A', r['group'], r['metric']))
    rh, W, left, bw = 20, 900, 230, 560
    img = np.full((rh * len(rows) + 50, W, 3), 255, np.uint8)
    cv2.putText(img, title, (8, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA)
    for i, r in enumerate(rows):
        y = 40 + i * rh
        b = r['band']
        lo = min(b['warn_lo'], r['value']); hi = max(b['warn_hi'], r['value'])
        span = max(hi - lo, 1e-9)
        X = lambda v: int(left + (v - lo) / span * bw)
        cv2.rectangle(img, (X(b['warn_lo']), y + 4), (X(b['warn_hi']), y + 14), (235, 235, 235), -1)
        cv2.rectangle(img, (X(b['pass_lo']), y + 4), (X(b['pass_hi']), y + 14), (200, 225, 200), -1)
        cv2.rectangle(img, (X(b['min']), y + 6), (X(b['max']), y + 12), (90, 140, 90), -1)
        cv2.circle(img, (X(r['value']), y + 9), 6, COL[r['status']], -1)
        cv2.circle(img, (X(r['value']), y + 9), 6, (0, 0, 0), 1)
        cv2.putText(img, f"{r['tier']} {r['metric']}", (6, y + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 1, cv2.LINE_AA)
        cv2.putText(img, f"{r['value']:.3g} [{b['min']:.3g}..{b['max']:.3g}]", (left + bw + 15, y + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (60, 60, 60), 1, cv2.LINE_AA)
    cv2.imwrite(out_png, img)
