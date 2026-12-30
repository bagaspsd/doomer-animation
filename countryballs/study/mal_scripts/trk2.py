from h import *
def comps(im,thr=50):
    ink=(im.max(axis=2)<thr).astype(np.uint8)
    ink=cv2.dilate(ink,np.ones((2,2),np.uint8))
    n,lab,st,cen=cv2.connectedComponentsWithStats((1-ink).astype(np.uint8),connectivity=4)
    return n,lab,st,cen
def track(f0,f1,seed,amin=3000,amax=22000):
    out=[];s=seed
    for f in range(f0,f1+1):
        im=fr(f);n,lab,st,cen=comps(im)
        # candidates: components with area in range, nearest centroid to seed
        best=None;bd=1e9
        for l in range(1,n):
            x,y,w,h,a=st[l]
            if a<amin or a>amax or w>300 or h>300: continue
            d=np.hypot(cen[l][0]-s[0],cen[l][1]-s[1])
            if d<bd:bd=d;best=l
        if best is None or bd>70: out.append((f,None));continue
        x,y,w,h,a=st[best];s=cen[best];out.append((f,(int(x),int(y),int(w),int(h),int(a),round(float(s[0]),1),round(float(s[1]),1))))
    return out
