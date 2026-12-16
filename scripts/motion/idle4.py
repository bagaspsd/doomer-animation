import json,cv2,numpy as np
C=json.load(open('out/idle_cands.json'));rows=[]
for r in C:
    v=r['video'];cap=cv2.VideoCapture(f'/home/user/ws/r13/ref/{v}.mp4')
    for _ in range(r['start']):cap.grab()
    G=[]
    while len(G)<r['frames']:
        ok,f=cap.read()
        if not ok:break
        G.append(cv2.cvtColor(cv2.resize(f,(540,960),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY))
    S=np.std(np.stack([g.astype(np.float32) for g in G]),axis=0);m=S>max(4.0,3*np.median(S));ys,xs=np.where(m)
    if len(xs)<600:continue
    x0,x1=np.percentile(xs,[5,95]).astype(int);y0,y1=np.percentile(ys,[5,95]).astype(int)
    res=[];tr=[]
    for i in range(1,len(G)):
        a=G[i-1][y0:y1,x0:x1];b=G[i][y0:y1,x0:x1]
        p=cv2.goodFeaturesToTrack(a,150,0.01,5)
        if p is None or len(p)<10:continue
        q,st,_=cv2.calcOpticalFlowPyrLK(a,b,p,None,winSize=(15,15),maxLevel=3);ok=st.ravel()==1
        M,_=cv2.estimateAffinePartial2D(p[ok],q[ok],method=cv2.RANSAC,ransacReprojThreshold=0.8)
        if M is None:continue
        w=cv2.warpAffine(b,M,(b.shape[1],b.shape[0]),flags=cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
        res.append(float(np.abs(w.astype(np.float32)-a).mean()));tr.append(float(np.hypot(M[0,2],M[1,2])))
    res=np.array(res);tr=np.array(tr)
    rows.append(dict(video=v,start=r['start'],frames=len(G),resid_median=float(np.median(res)),resid_still_lt1=float((res<1.0).mean()),resid_still_lt2=float((res<2.0).mean()),rigid_shift_px_per_frame_median=float(np.median(tr)*2)))
json.dump(rows,open('out/idle_rows2.json','w'),indent=1)
for q in rows:print(q['video'],q['start'],q['frames'],'resid med',round(q['resid_median'],2),'<1',round(q['resid_still_lt1'],2),'<2',round(q['resid_still_lt2'],2),'rigid px/f',round(q['rigid_shift_px_per_frame_median'],2))
