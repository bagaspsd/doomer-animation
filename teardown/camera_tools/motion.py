import sys, json, subprocess, numpy as np, cv2
vid, out = sys.argv[1], sys.argv[2]
W,H = 270,480
cmd=['ffmpeg','-loglevel','error','-i',vid,'-vf',f'scale={W}:{H}','-pix_fmt','gray','-f','rawvideo','-']
p=subprocess.Popen(cmd,stdout=subprocess.PIPE)
prev=None; rows=[]; i=0
orb_params=dict(maxCorners=300,qualityLevel=0.01,minDistance=6,blockSize=5)
while True:
    b=p.stdout.read(W*H)
    if len(b)<W*H: break
    g=np.frombuffer(b,np.uint8).reshape(H,W)
    if prev is None:
        rows.append([i,0,0,1,0,0,0,0,0]); prev=g; i+=1; continue
    # cut metrics
    d=np.mean(np.abs(g.astype(np.int16)-prev.astype(np.int16)))
    h1=cv2.calcHist([g],[0],None,[32],[0,256]); h0=cv2.calcHist([prev],[0],None,[32],[0,256])
    hd=float(cv2.compareHist(h0,h1,cv2.HISTCMP_BHATTACHARYYA))
    pts=cv2.goodFeaturesToTrack(prev,mask=None,**orb_params)
    tx=ty=rot=0.;sc=1.;inl=0;n=0
    if pts is not None and len(pts)>=12:
        nxt,st,err=cv2.calcOpticalFlowPyrLK(prev,g,pts,None,winSize=(21,21),maxLevel=3)
        ok=st.ravel()==1
        a=pts[ok].reshape(-1,2); bb=nxt[ok].reshape(-1,2); n=len(a)
        if n>=10:
            M,mask=cv2.estimateAffinePartial2D(a,bb,method=cv2.RANSAC,ransacReprojThreshold=1.5)
            if M is not None:
                sc=float(np.hypot(M[0,0],M[1,0])); rot=float(np.arctan2(M[1,0],M[0,0]))
                # translation of image centre
                c=np.array([W/2,H/2]); c2=M[:,:2]@c+M[:,2]
                tx,ty=float(c2[0]-c[0]),float(c2[1]-c[1]); inl=int(mask.sum())
    rows.append([i,float(d),hd,sc,tx/W,ty/H,rot,inl,n]); prev=g; i+=1
json.dump(dict(cols=['f','absdiff','histd','scale','tx','ty','rot','inl','n'],rows=rows),open(out,'w'))
print(vid,i)
