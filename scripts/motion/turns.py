import sys,json;sys.path.insert(0,'/home/user/coup-short/scripts/motion')
import char_metrics as cm, numpy as np, cv2
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
def onset(sig,thr=(0.1,0.9)):
    s=np.asarray(sig,float);a,b=s[0],s[-1]
    if abs(b-a)<1e-9:return None
    k=(s-a)/(b-a);i0=int(np.argmax(k>=thr[0]));i1=int(np.argmax(k>=thr[1]));return i0,i1
def go(name,video,f0,f1,seed,head,torso,sc=0.5,kind='csrt'):
    fr,fps=cm.read_frames(f'/home/user/ws/r13/ref/{video}.mp4',f0,f1,sc);si=seed-f0
    H=cm.track(fr,tuple(v*sc for v in head),si,kind);T=cm.track(fr,tuple(v*sc for v in torso),si,kind)
    Hw=H['w'][si]
    rx=(H['cx']-T['cx'])/Hw;ry=(H['cy']-T['cy'])/Hw
    return fr,H,T,rx,ry,Hw
if __name__=='__main__':
    out={}
    # japan worker head turn 176-200: boxes at seed 156 (540-scale given earlier): head (215,325,360,445) torso (240,470,340,590)
    fr,H,T,rx,ry,Hw=go('jw','japan',150,205,156,(430,650,720,890),(480,940,680,1180))
    t=np.arange(150,206)
    print('japan worker rx',np.round(rx,2).tolist());np.save('out/turn_jw.npy',np.array([t,rx,ry]))
    cm.overlay(fr,dict(h=H,t=T),150,'/tmp/claude-0/s/366678236081/scratchpad/turn_jw.jpg',every=3,cols=9,w=120)
