from h import *
import pickle,sys
def letters(im):
    wh=(im.min(axis=2)>235).astype(np.uint8)
    ink=(im.max(axis=2)<60).astype(np.uint8)
    n,lab,st,cen=cv2.connectedComponentsWithStats(wh,connectivity=8)
    ring=cv2.dilate(wh,np.ones((7,7),np.uint8))-wh
    keep=np.zeros_like(wh)
    for l in range(1,n):
        x,y,w,h,a=st[l]
        if not(12<=h<=34 and 2<=w<=28 and a>=15):continue
        if y>500: continue
        m=(lab[max(0,y-4):y+h+4,max(0,x-4):x+w+4]==l)
        rg=ring[max(0,y-4):y+h+4,max(0,x-4):x+w+4].astype(bool)
        # ink fraction around the letter
        ik=ink[max(0,y-4):y+h+4,max(0,x-4):x+w+4].astype(bool)
        fr_=(ik&rg).sum()/max(1,rg.sum())
        if fr_>0.6: keep[lab==l]=1
    return keep
if __name__=='__main__':
    out=[]
    a,b=int(sys.argv[1]),int(sys.argv[2])
    for f in range(a,b+1):
        k=letters(fr(f));ys,xs=np.nonzero(k)
        out.append((f,int(k.sum()),None if len(xs)<30 else (int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())),cv2.resize(k*255,(72,72),interpolation=cv2.INTER_AREA)))
    pickle.dump(out,open(f'sub_{a}.pkl','wb'))
