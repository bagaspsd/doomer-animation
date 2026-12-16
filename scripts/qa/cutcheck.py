"""Visual check of the cut detector: montage of frames (default 4 per second) with a red bar on the frame in which a cut was found.
usage: cutcheck.py video.mp4 out.png [t0 t1 fps]"""
import sys, numpy as np, cv2
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import vidmetrics as vm

def main():
    v, out = sys.argv[1], sys.argv[2]
    t0 = float(sys.argv[3]) if len(sys.argv) > 3 else 0
    t1 = float(sys.argv[4]) if len(sys.argv) > 4 else 24
    fps = float(sys.argv[5]) if len(sys.argv) > 5 else 4
    small = np.array([cv2.resize(f, (90, 160), interpolation=cv2.INTER_AREA) for f in vm.frames(v)])
    cuts, _ = vm.detect_cuts(vm.cut_features(small))
    tw, th = 112, 200
    ts = np.arange(t0, t1, 1 / fps)
    cols = 16
    rows = int(np.ceil(len(ts) / cols))
    sheet = np.zeros((rows * th, cols * tw, 3), np.uint8)
    cap = cv2.VideoCapture(v)
    for n, t in enumerate(ts):
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, f = cap.read()
        if not ok: continue
        f = cv2.resize(f, (tw, th), interpolation=cv2.INTER_AREA)
        hit = [c for c in cuts if t - 0.5 / fps < c <= t + 0.5 / fps]
        if hit:
            f[:6] = (0, 0, 255)
        cv2.putText(f, f'{t:.2f}', (3, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1, cv2.LINE_AA)
        r, c = divmod(n, cols)
        sheet[r * th:(r + 1) * th, c * tw:(c + 1) * tw] = f
    cv2.imwrite(out, sheet)
    print(len(cuts), 'cuts', [round(c, 2) for c in cuts if t0 <= c < t1])
main()
