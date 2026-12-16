"""Focal length (FOV) from vanishing points: LSD segments -> RANSAC VPs -> orthogonality f^2 = -(v1.v2)."""
import numpy as np, cv2, itertools, math
lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)

def segments(gray, minlen):
    r = lsd.detect(gray)[0]
    if r is None: return np.zeros((0,4))
    s = r.reshape(-1,4); L = np.hypot(s[:,2]-s[:,0], s[:,3]-s[:,1])
    return s[L>=minlen]

def vp_ransac(P1,P2,mask,rng,iters=600,tol=math.radians(1.6)):
    # P1,P2: segment endpoints centred coords (N,2). returns best vp (hom 3-vector), inlier mask, weight
    N=len(P1); idx=np.where(mask)[0]
    if len(idx)<4: return None
    h1=np.c_[P1,np.ones(N)]; h2=np.c_[P2,np.ones(N)]
    lines=np.cross(h1,h2); lines/= (np.linalg.norm(lines[:,:2],axis=1,keepdims=True)+1e-9)
    mid=(P1+P2)/2; dirs=P2-P1; Ls=np.linalg.norm(dirs,axis=1); dirs/=Ls[:,None]
    best=None;bw=0
    for _ in range(iters):
        a,b=rng.choice(idx,2,replace=False)
        v=np.cross(lines[a],lines[b])
        if np.linalg.norm(v)<1e-9: continue
        # direction from midpoint to vp
        if abs(v[2])<1e-9*np.linalg.norm(v[:2]): d=np.tile(v[:2]/np.linalg.norm(v[:2]),(N,1))
        else:
            vv=v[:2]/v[2]; d=vv-mid; n=np.linalg.norm(d,axis=1,keepdims=True)+1e-9; d=d/n
        cosang=np.abs((d*dirs).sum(1))
        inl=mask&(cosang>math.cos(tol))
        w=Ls[inl].sum()
        if w>bw: bw=w;best=(v,inl)
    if best is None: return None
    v,inl=best
    # refine: least squares intersection of inlier lines
    A=lines[inl][:,:3]; u,s,vt=np.linalg.svd(A); v=vt[-1]
    return v,inl,bw

def focal_from_frame(gray, rng=None, minlen_frac=0.045):
    H,W=gray.shape; rng=rng or np.random.default_rng(1)
    s=segments(gray, minlen_frac*H)
    if len(s)<12: return None
    c=np.array([W/2,H/2]); P1=s[:,:2]-c; P2=s[:,2:]-c
    mask=np.ones(len(s),bool); vps=[]
    for k in range(3):
        r=vp_ransac(P1,P2,mask,rng)
        if r is None: break
        v,inl,w=r
        if inl.sum()<5: break
        vps.append((v,w,inl.sum())); mask&=~inl
    out=[]
    for (a,wa,na),(b,wb,nb) in itertools.combinations(vps,2):
        if abs(a[2])<1e-6*np.linalg.norm(a) or abs(b[2])<1e-6*np.linalg.norm(b): continue
        va=a[:2]/a[2]; vb=b[:2]/b[2]
        f2=-(va@vb)
        if f2>0: out.append((math.sqrt(f2)/H, min(wa,wb)/H, va/H, vb/H))
    return dict(vps=[(v.tolist(),w/H,int(n)) for v,w,n in vps], f=out, nseg=len(s))

def fov_from_fn(fn):  # fn = f / H  (vertical FOV)
    return 2*math.degrees(math.atan(0.5/fn))
