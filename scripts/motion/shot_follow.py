#!/usr/bin/env python3
"""
shot_follow.py - lead room and camera lag for character-follow shots.

    python3 shot_follow.py follow_list.json --out follow.json [--strips DIR]

follow_list.json = [{"id":"R3","video":"/path.mp4","t0":13.9,"t1":17.3,"box":[x,y,w,h]}, ...]
  box = the subject's HEAD box on the first frame, in 270x480 analysis pixels (a head box is cheap to read off a
  frame with a grid; the tracker (OpenCV MIL) then follows it).  Per shot the script reports (px are 1080-wide px):
  * subject screen position s(t) relative to the frame centre (dx, dy)  [tracked head centre]
  * background (camera) motion per frame: median of the top-band / bottom-band / outer-ring LK similarity fits
  * subject world position w(t) = s(t) - cumulative background content motion  (image px, same depth assumed)
  * travel direction = net world displacement of the subject while it moves (|v_w| > 15 % of its peak)
  * lead room = mean over moving frames of the subject's offset from the frame centre ALONG the travel direction
    (negative = the subject sits behind the centre, i.e. there is room in front of him), px and % of frame width
  * lag: frames between subject start/stop and camera start/stop (speed along travel; start = first frame of >= 3
    consecutive frames above 20 % of that signal's peak, stop = last such frame), plus the lag of the maximum
    cross-correlation of camera speed against subject world speed (positive = camera is late)
  * follow ratio = camera displacement / subject world displacement along travel.
"""
import argparse, json, math, os, subprocess, sys
import numpy as np
import cv2

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot_catalogue as SC

DW, DH = SC.DW, SC.DH
K = SC.K

def decode_range(path, t0, t1):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t0:.3f}', '-i', path, '-t', f'{t1 - t0:.3f}', '-vf', f'fps=30,scale={DW}:{DH}:flags=area',
                        '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], capture_output=True)
    return np.frombuffer(r.stdout, np.uint8).reshape(-1, DH, DW, 3)

def track_head(frames, box):
    tr = cv2.TrackerMIL_create()
    tr.init(frames[0], tuple(int(v) for v in box))
    out = [(box[0] + box[2] / 2, box[1] + box[3] / 2, box[2], box[3], 1)]
    for f in frames[1:]:
        ok, b = tr.update(f)
        if ok: out.append((b[0] + b[2] / 2, b[1] + b[3] / 2, b[2], b[3], 1))
        else: out.append((out[-1][0], out[-1][1], out[-1][2], out[-1][3], 0))
    return np.array(out, float)

def bg_motion(frames):
    """per frame pair content translation (px@1080) of the background: median of top / bottom / ring layer fits."""
    SC._G['gray'] = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames]
    SC._G['reg'] = SC._regions(); SC._G['hist'] = [SC.hsv_hist(f) for f in frames]
    SC._G['win'] = cv2.createHanningWindow((DW, DH), cv2.CV_32F)
    tx = np.zeros(len(frames) - 1); ty = np.zeros(len(frames) - 1)
    for i in range(1, len(frames)):
        m = SC.pair_metrics(i)
        v = [(m[k][2], m[k][3]) for k in ('top', 'bot', 'bg') if m[k] is not None and m[k][4] >= 6]
        if v:
            tx[i - 1] = float(np.median([a for a, _ in v])); ty[i - 1] = float(np.median([b for _, b in v]))
    return tx, ty

def smooth(x, n=5):
    return SC.smooth(np.asarray(x, float), n)

def edges(sig, frac=0.2, run=3):
    pk = np.max(np.abs(sig)) + 1e-9
    act = np.abs(sig) > frac * pk
    idx = [i for i in range(len(act) - run + 1) if act[i:i + run].all()]
    if not idx: return None, None
    return idx[0], idx[-1] + run - 1

def analyse(item, strips=None):
    fr = decode_range(item['video'], item['t0'], item['t1'])
    tr = track_head(fr, item['box'])
    tx, ty = bg_motion(fr)
    s = tr[:, :2] * K                                   # px@1080
    dx = s[:, 0] - 540.0; dy = s[:, 1] - 960.0
    cx = np.r_[0, np.cumsum(tx)]; cy = np.r_[0, np.cumsum(ty)]      # content shift since the first frame
    w = s - np.c_[cx, cy]                                # subject in background-anchored coordinates
    vw = np.gradient(smooth(w[:, 0])), np.gradient(smooth(w[:, 1]))
    vw = np.c_[vw[0], vw[1]]
    spd = np.hypot(vw[:, 0], vw[:, 1])
    mv = spd > 0.15 * spd.max()
    net = w[mv][-1] - w[mv][0] if mv.sum() > 3 else w[-1] - w[0]
    if np.linalg.norm(net) < 1e-6: net = np.array([1.0, 0.0])
    u = net / np.linalg.norm(net)                        # travel direction (image axes)
    off = (np.c_[dx, dy] @ u)                            # offset of subject from centre along travel
    vc = -np.c_[smooth(tx), smooth(ty)]                  # camera velocity = minus content velocity
    cam_along = vc @ u; sub_along = vw @ u
    cam_along = np.r_[cam_along, cam_along[-1]] if len(cam_along) == len(sub_along) - 1 else cam_along
    ss, se = edges(sub_along); cs, ce = edges(cam_along)
    # cross-correlation lag on the ACCELERATION along travel (timing-specific; speed itself shares slow trends)
    a = np.gradient(smooth(cam_along, 5)); b = np.gradient(smooth(sub_along, 5)); lag = None; cc = None
    if a.std() > 1e-6 and b.std() > 1e-6:
        best = None
        for L in range(-12, 13):
            if L >= 0: x1, x2 = a[L:], b[:len(b) - L]
            else: x1, x2 = a[:len(a) + L], b[-L:]
            n = min(len(x1), len(x2))
            if n < 12: continue
            c = float(np.corrcoef(x1[:n], x2[:n])[0, 1])
            if best is None or c > best[0]: best = (c, L)
        if best is not None: cc, lag = best
    # start/stop lag only when the signal really starts/stops inside the shot (not already above 20 % in the first 3 frames)
    def inside(sig):
        pk = np.max(np.abs(sig)) + 1e-9
        return bool(np.abs(sig[:3]).max() < 0.2 * pk), bool(np.abs(sig[-3:]).max() < 0.2 * pk)
    ss_in, se_in = inside(sub_along); cs_in, ce_in = inside(cam_along)
    if not (ss_in and cs_in): ss = cs = None
    if not (se_in and ce_in): se = ce = None
    cam_disp = float((vc @ u).sum()); sub_disp = float(sub_along.sum())
    res = dict(id=item['id'], video=os.path.basename(item['video']), t0=item['t0'], t1=item['t1'], frames=len(fr),
               track_ok_frac=round(float(tr[:, 4].mean()), 2),
               travel_dir_deg=round(math.degrees(math.atan2(u[1], u[0])), 0),
               subject_world_disp_px=round(sub_disp, 0), camera_disp_along_px=round(cam_disp, 0),
               follow_ratio=round(cam_disp / sub_disp, 2) if abs(sub_disp) > 30 else None,
               subject_screen_dx_mean_px=round(float(dx.mean()), 0), subject_screen_dy_mean_px=round(float(dy.mean()), 0),
               subject_screen_dx_range_px=[round(float(dx.min()), 0), round(float(dx.max()), 0)],
               subject_screen_dy_range_px=[round(float(dy.min()), 0), round(float(dy.max()), 0)],
               lead_offset_along_travel_mean_px=round(float(off[mv].mean()) if mv.sum() else float(off.mean()), 0),
               lead_offset_pctW=round(float((off[mv].mean() if mv.sum() else off.mean()) / 10.8), 1),
               subject_start_f=ss, subject_stop_f=se, camera_start_f=cs, camera_stop_f=ce,
               start_lag_frames=(cs - ss) if (ss is not None and cs is not None) else None,
               stop_lag_frames=(ce - se) if (se is not None and ce is not None) else None,
               xcorr_lag_frames=lag, xcorr=(round(cc, 2) if cc is not None else None),
               subject_peak_speed_px_per_frame=round(float(np.abs(sub_along).max()), 1), camera_peak_speed_px_per_frame=round(float(np.abs(cam_along).max()), 1))
    if strips:
        os.makedirs(strips, exist_ok=True)
        from PIL import Image, ImageDraw
        idx = list(range(0, len(fr), max(1, len(fr) // 12)))[:12]
        tiles = []
        for i in idx:
            im = fr[i].copy(); x, y, bw, bh, _ = tr[i]
            cv2.rectangle(im, (int(x - bw / 2), int(y - bh / 2)), (int(x + bw / 2), int(y + bh / 2)), (0, 0, 255), 2)
            cv2.drawMarker(im, (DW // 2, DH // 2), (0, 255, 0), cv2.MARKER_CROSS, 20, 1)
            tiles.append(cv2.resize(im, (108, 192)))
        Image.fromarray(cv2.cvtColor(np.hstack(tiles), cv2.COLOR_BGR2RGB)).save(os.path.join(strips, f"{item['id']}.jpg"), quality=85)
    res['series'] = dict(t=[round(i / 30, 3) for i in range(len(fr))], screen_dx=[round(float(v), 1) for v in dx], screen_dy=[round(float(v), 1) for v in dy],
                         cam_speed_along=[round(float(v), 2) for v in cam_along], subject_world_speed_along=[round(float(v), 2) for v in sub_along])
    return res

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('list'); ap.add_argument('--out'); ap.add_argument('--strips')
    a = ap.parse_args()
    items = json.load(open(a.list)); out = []
    for it in items:
        r = analyse(it, a.strips); out.append(r)
        print(r['id'], 'follow', r['follow_ratio'], 'lead', r['lead_offset_pctW'], 'start lag', r['start_lag_frames'], 'stop lag', r['stop_lag_frames'], 'xcorr', r['xcorr_lag_frames'], r['xcorr'], 'ok', r['track_ok_frac'])
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)

if __name__ == '__main__':
    main()
