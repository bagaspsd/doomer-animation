"""Per-frame defocus statistics: edge-width distribution (px at 1080 wide), share of edge points that are soft, and
vertical split (top/mid/bottom thirds)."""
import sys, json, subprocess, numpy as np, cv2
vid,out=sys.argv[1],sys.argv[2]
W,H=540,960
p=subprocess.Popen(['ffmpeg','-loglevel','error','-i',vid,'-vf',f'fps=4,scale={W}:{H}','-pix_fmt','gray','-f','rawvideo','-'],stdout=subprocess.PIPE)
res=[];i=0
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
while True:
    b=p.stdout.read(W*H)
    if len(b)<W*H: break
    g=np.frombuffer(b,np.uint8).reshape(H,W).astype(np.float32)
    gs=cv2.GaussianBlur(g,(0,0),0.8)
    gx=cv2.Sobel(gs,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(gs,cv2.CV_32F,0,1,ksize=3)/8
    mag=np.hypot(gx,gy)
    # strong edge candidates: local max of mag in 3x3 and above threshold
    mx=cv2.dilate(mag,np.ones((3,3),np.uint8))
    cand=(mag>=mx)&(mag>2.0)
    ys,xs=np.nonzero(cand)
    if len(ys)>6000:
        sel=np.random.default_rng(i).choice(len(ys),6000,replace=False); ys,xs=ys[sel],xs[sel]
    if len(ys)<50:
        res.append(dict(t=i*0.25,n=0)); i+=1; continue
    m=mag[ys,xs]; dx=gx[ys,xs]/m; dy=gy[ys,xs]/m
    # contrast along gradient direction over +-14 px
    ss=np.arange(-14,15,1.0,dtype=np.float32)
    px=xs[:,None]+dx[:,None]*ss[None,:]; py=ys[:,None]+dy[:,None]*ss[None,:]
    prof=cv2.remap(gs,px.astype(np.float32),py.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    # contrast of the step: median of last 4 samples minus first 4 samples, sign by gradient
    lo=prof[:,:4].mean(1); hi=prof[:,-4:].mean(1)
    con=np.abs(hi-lo)
    ok=con>25
    w=np.where(ok,con/np.maximum(m,1e-3),np.nan)  # edge width px at 540 scale
    w=w[ok]; ysok=ys[ok]
    if len(w)<30:
        res.append(dict(t=i*0.25,n=int(len(w)))); i+=1; continue
    w2=w*2.0  # px at 1080 wide
    def thirds(mask):
        return float(np.mean(w2[mask]>8)) if mask.sum()>10 else None
    r=dict(t=i*0.25,n=int(len(w2)),p50=float(np.percentile(w2,50)),p90=float(np.percentile(w2,90)),
           soft=float(np.mean(w2>8)),vsoft=float(np.mean(w2>16)),
           soft_top=thirds(ysok<H/3),soft_mid=thirds((ysok>=H/3)&(ysok<2*H/3)),soft_bot=thirds(ysok>=2*H/3))
    res.append(r); i+=1
json.dump(res,open(out,'w'))
print(vid,i)
