import json,numpy as np,cv2,subprocess,sys
T=json.load(open('trans.json'))
res={}
def heads(img):
    hsv=cv2.cvtColor(img,cv2.COLOR_BGR2HSV)
    m=((hsv[...,1]<45)&(hsv[...,2]>200)).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,lab,st,cen=cv2.connectedComponentsWithStats(m)
    H,W=m.shape; out=[]
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if a<0.0015*W*H: continue
        # circularity via contour with holes filled
        cm=(lab==i).astype(np.uint8)
        cnts,_=cv2.findContours(cm,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        c=max(cnts,key=cv2.contourArea); A=cv2.contourArea(c); P=cv2.arcLength(c,True)
        if P==0: continue
        circ=4*np.pi*A/P/P; asp=w/h
        if circ>0.72 and 0.75<asp<1.35 and A>0.0015*W*H: out.append((np.sqrt(4*A/np.pi)/W,x/W,y/H))
    return out
for id in ['jar','japan','cashier','tickets','memory']:
    vid=f'/home/user/ws/ref5/{id}/work/video.mp4'
    W,H=270,480
    b=subprocess.run(['ffmpeg','-loglevel','error','-i',vid,'-vf',f'fps=6,scale={W}:{H}','-pix_fmt','bgr24','-f','rawvideo','-'],capture_output=True).stdout
    G=np.frombuffer(b,np.uint8).reshape(-1,H,W,3)
    d=[]
    for i,g in enumerate(G):
        hs=heads(g); 
        d.append(max(hs)[0] if hs else 0)   # largest head diameter as frac of width
    res[id]=d
    a=np.array(d); print(id,len(a),'frames with head %.2f'%(a>0).mean(),'pct of width diam',np.percentile(a[a>0],[10,25,50,75,90]).round(2))
json.dump(res,open('heads.json','w'))
