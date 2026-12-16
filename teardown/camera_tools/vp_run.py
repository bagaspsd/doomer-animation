import sys, json, subprocess, numpy as np
sys.path.insert(0,'/home/user/ws/r8_camera/work/an')
from vp import *
vid,out=sys.argv[1],sys.argv[2]
W,H=540,960
p=subprocess.Popen(['ffmpeg','-loglevel','error','-i',vid,'-vf',f'fps=2,scale={W}:{H}','-pix_fmt','gray','-f','rawvideo','-'],stdout=subprocess.PIPE)
res=[];i=0
while True:
    b=p.stdout.read(W*H)
    if len(b)<W*H: break
    g=np.frombuffer(b,np.uint8).reshape(H,W)
    r=focal_from_frame(g,np.random.default_rng(i))
    if r:
        r['t']=i*0.5; r['fovs']=[(round(fov_from_fn(f[0]),1),round(f[1],2)) for f in r['f']]; r.pop('f')
        res.append(r)
    i+=1
json.dump(res,open(out,'w'))
print(vid,i,len(res))
