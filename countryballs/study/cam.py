import cv2,numpy as np,sys,json,os
nm=sys.argv[1]; R='assets/references/'+nm; n=len(os.listdir(R))
orb=cv2.ORB_create(1500); bf=cv2.BFMatcher(cv2.NORM_HAMMING,crossCheck=True)
def load(i):
    g=cv2.imread(f'{R}/{i:04d}.png',0)
    g=g[40:520,:]  # skip top subtitles/comment + watermark region
    return g
rows=[];prev=load(1);pk=orb.detectAndCompute(prev,None)
for i in range(2,n+1):
    cur=load(i);ck=orb.detectAndCompute(cur,None)
    s=1.0;tx=ty=0.0;inl=0
    if pk[1] is not None and ck[1] is not None and len(pk[0])>12 and len(ck[0])>12:
        m=bf.match(pk[1],ck[1])
        if len(m)>12:
            a=np.float32([pk[0][x.queryIdx].pt for x in m]);b=np.float32([ck[0][x.trainIdx].pt for x in m])
            M,mask=cv2.estimateAffinePartial2D(a,b,method=cv2.RANSAC,ransacReprojThreshold=2.0)
            if M is not None:
                s=float(np.hypot(M[0,0],M[1,0]));tx=float(M[0,2]);ty=float(M[1,2]);inl=int(mask.sum())
    d=float(np.abs(cur.astype(float)-prev.astype(float)).mean())
    br=float(cur.mean())
    rows.append((i,round(s,4),round(tx,2),round(ty,2),inl,round(d,2),round(br,1)))
    prev,pk=cur,ck
json.dump(rows,open(f'study/cam_{nm}.json','w'))
print(nm,len(rows))
