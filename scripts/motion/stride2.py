import sys,json;sys.path.insert(0,'/home/user/coup-short/scripts/motion')
import char_metrics as cm, numpy as np
from scipy.signal import savgol_filter,find_peaks
F=1030.;C=2.73
def clip(name,video,f0,f1,seed,box,kind='lk',cad=None,sc=0.5):
    fr,fps=cm.read_frames(f'/home/user/ws/r13/ref/{video}.mp4',f0,f1,sc);si=seed-f0
    T=cm.track(fr,tuple(v*sc for v in box),si,kind)
    w=savgol_filter(T['w']*(0.5/sc),7,2) if len(T['w'])>9 else T['w']
    z=F/(C*w);v=np.gradient(savgol_filter(z,9,2))*30   # BH/s, + = moving away
    sp=np.abs(v);pk=sp.max();on=np.where(sp>0.1*pk)[0]
    y=T['cy'];res=y-np.polyval(np.polyfit(np.arange(len(y)),y,3),np.arange(len(y)))
    fh,ah,st=cm.dominant_freq(res,30,1.2,5.0)
    cadence=cad or fh
    mid=sp[len(sp)//4:3*len(sp)//4].mean()
    print(f'{name}: frames {f0}-{f1} z {z[0]:.2f}->{z[-1]:.2f} BH, peak speed {pk:.2f}, mid speed {mid:.2f} BH/s, move frames {f0+on[0]}-{f0+on[-1]} ramp-up {int(np.argmax(sp)-on[0])} f, stop {int(on[-1]-np.argmax(sp))} f, bob Hz fft {fh} acf {ah}, step = {mid/cadence:.2f} BH (cadence {cadence:.2f})')
    return dict(name=name,video=video,frames=[f0,f1],z0=float(z[0]),z1=float(z[-1]),peak_BH_s=float(pk),mid_BH_s=float(mid),ramp_up_frames=int(np.argmax(sp)-on[0]),stop_frames=int(on[-1]-np.argmax(sp)),bob_hz=fh,step_BH=float(mid/cadence))
R=[]
R.append(clip('lottery hat-man away','lottery',266,306,280,(450,660,1040,940)))
R.append(clip('japan coworker approach','japan',1300,1322,1310,(650,750,940,1040)))
R.append(clip('memory kid skip','memory',1008,1042,1026,(290,840,570,1100)))
R.append(clip('japan boss+worker (cam moving)','japan',150,182,156,(430,650,720,890)))
json.dump(R,open('out/stride2.json','w'),indent=1)
