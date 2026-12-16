"""Cache per-video raw analysis (pickles) for the references + any extra video:  run_videos.py [id=path ...]"""
import sys, os, json, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import qa_profile as pf
CACHE = os.environ.get('QA_CACHE', '/tmp/qa_cache'); os.makedirs(CACHE, exist_ok=True)
vids = {k: f'/home/user/ws/ref5/{k}/work/video.mp4' for k in ['jar', 'japan', 'cashier', 'tickets', 'memory']}
vids['titanic'] = '/home/user/coup-short/out/titanic/titanic_final.mp4'
for a in sys.argv[1:]:
    k, p = a.split('=', 1); vids[k] = p
for k, p in vids.items():
    c = f'{CACHE}/{k}.pkl'
    if os.path.exists(c): continue
    pf.video_profile(p, progress=False, cache=c)
    print('done', k, flush=True)
