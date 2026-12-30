import cv2,numpy as np,json
R='/home/user/doomer-animation/countryballs/'
def fr(f,nm='mal'): return cv2.imread(R+f'assets/references/{nm}/{f:04d}.png')
def fs(frames,out,sc=1.0,cols=None,crop=None,nm='mal'):
    ims=[]
    for f in frames:
        im=fr(f,nm)
        if crop: x0,y0,x1,y1=crop;im=im[y0:y1,x0:x1]
        im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA if sc<1 else cv2.INTER_CUBIC)
        cv2.rectangle(im,(0,im.shape[0]-18),(52,im.shape[0]),(0,0,0),-1)
        cv2.putText(im,str(f),(3,im.shape[0]-5),cv2.FONT_HERSHEY_SIMPLEX,0.5,(0,255,255),1)
        ims.append(im)
    cols=cols or len(ims);rows=[]
    for i in range(0,len(ims),cols):
        r=ims[i:i+cols]
        while len(r)<cols:r.append(np.zeros_like(ims[0]))
        rows.append(np.hstack(r))
    cv2.imwrite(out,np.vstack(rows))
