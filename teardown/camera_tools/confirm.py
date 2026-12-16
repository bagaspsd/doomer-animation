import sys,subprocess,json,numpy as np,cv2
sys.path.insert(0,'/home/user/ws/r8_camera/work/an')
from shots import peaks
id=sys.argv[1]
vid=f'/home/user/ws/ref5/{id}/work/video.mp4'
W,H=270,480
b=subprocess.run(['ffmpeg','-loglevel','error','-i',vid,'-vf',f'scale={W}:{H}','-pix_fmt','gray','-f','rawvideo','-'],capture_output=True).stdout
G=np.frombuffer(b,np.uint8).reshape(-1,H,W); N=len(G)
s=np.load(f'sc_{id}.npy')
cands=peaks(s,0.05,gap=5)
orb=cv2.ORB_create(700,fastThreshold=10)
bf=cv2.BFMatcher(cv2.NORM_HAMMING,crossCheck=False)
def feats(i):
    i=min(max(i,0),N-1); kp,d=orb.detectAndCompute(G[i],None); return kp,d
def inl(i,j):
    k1,d1=feats(i);k2,d2=feats(j)
    if d1 is None or d2 is None or len(k1)<10 or len(k2)<10: return 0
    m=bf.knnMatch(d1,d2,k=2); good=[a for a,b2 in (x for x in m if len(x)==2) if a.distance<0.75*b2.distance]
    if len(good)<8: return len(good)//2
    A=np.float32([k1[g.queryIdx].pt for g in good]);B=np.float32([k2[g.trainIdx].pt for g in good])
    M,mask=cv2.estimateAffinePartial2D(A,B,method=cv2.RANSAC,ransacReprojThreshold=3)
    return int(mask.sum()) if mask is not None else 0
out=[]
for c in cands:
    x=inl(c-7,c+7); y1=inl(c-14,c-7); y2=inl(c+7,c+14)
    ctl=max(1,min(y1,y2))
    out.append(dict(f=int(c),t=c/30,s=float(s[c]),x=x,y1=y1,y2=y2,ratio=x/ctl))
json.dump(out,open(f'conf_{id}.json','w'))
print(id,len(out))
