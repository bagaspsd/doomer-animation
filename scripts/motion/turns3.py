import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'/home/user/coup-short/scripts/motion')
from turns import *
def events(name,video,f0,f1,seed,head,torso,kind='csrt'):
    fr,H,T,rx,ry,Hw=go(name,video,f0,f1,seed,head,torso,kind=kind)
    cm.overlay(fr,dict(h=H,t=T),f0,f'/tmp/claude-0/s/366678236081/scratchpad/ev_{name}.jpg',every=3,cols=10,w=100)
    rel=np.hypot(rx-np.median(rx),ry-np.median(ry));hv=np.hypot(np.gradient(H['cx']),np.gradient(H['cy']))*2/ (Hw*2)  # Hw/frame
    tv=np.hypot(np.gradient(T['cx']),np.gradient(T['cy']))*2/(Hw*2)
    print(name,'rel max',round(float(rel.max()),2),'at',int(f0+np.argmax(rel)));print(' rx',np.round(rx,2).tolist());print(' ry',np.round(ry,2).tolist())
    print(' head speed Hw/f',np.round(hv,3).tolist());print(' torso speed Hw/f',np.round(tv,3).tolist())
events('jar753','jar',753,805,780,(312,708,660,1008),(360,1008,610,1300))
events('lottery1','lottery',1,31,16,(360,720,720,1080),(400,1090,680,1300))
events('japan374','japan',368,412,382,(550,820,910,1140),(770,1040,1060,1380))
