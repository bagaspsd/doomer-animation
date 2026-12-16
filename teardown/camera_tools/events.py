import sys; sys.path.insert(0,'/home/user/ws/r8_camera/work/an')
import numpy as np, json
from cuts import load
def events(id):
    R=load(id); f,ad,hd,sc,tx,ty,rot,inl,n=R.T
    N=len(f)
    # running median inliers
    med=np.array([np.median(inl[max(0,i-45):i+46]) for i in range(N)])
    flag=(inl<0.4*med)|(ad>26)|(hd>0.3)
    ev=[];i=0
    while i<N:
        if flag[i]:
            j=i; gap=0; k=i
            while k<N and gap<=4:
                if flag[k]: j=k; gap=0
                else: gap+=1
                k+=1
            seg=slice(i,j+1)
            ev.append(dict(a=i,b=j,peak=float(ad[seg].max()),minin=float(inl[seg].min()),hd=float(hd[seg].max()),
                          mtx=float(np.abs(tx[seg]).max()),msc=float(np.abs(np.log(sc[seg])).max())))
            i=k
        else: i+=1
    return ev,R
if __name__=='__main__':
    for id in sys.argv[1:]:
        ev,R=events(id); print(id,len(ev))
        for e in ev: print(f"  {e['a']/30:6.2f}-{e['b']/30:6.2f} n={e['b']-e['a']+1:2d} ad={e['peak']:.0f} inl={e['minin']:.0f} hd={e['hd']:.2f} tx={e['mtx']:.2f} dsc={e['msc']:.2f}")
