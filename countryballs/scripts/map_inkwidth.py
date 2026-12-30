# Coast/border ink width measured perpendicular to the contour (mass/dip estimator).  Same code for reference and ours.
import cv2,numpy as np,sys
sys.path.insert(0,'scripts'); from map_measure import ocean_mask
from scipy.ndimage import map_coordinates
def lum(img): return cv2.cvtColor(img,cv2.COLOR_BGR2GRAY).astype(np.float32)
def coast_ink(img, box, half=7):
    x0,y0,x1,y1=box; L=lum(img); m=ocean_mask(img)[y0:y1,x0:x1]; m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
    cs,_=cv2.findContours(m,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); W=[];D=[]
    t=np.arange(-half,half+0.01,0.25)
    for c in cs:
        if len(c)<40: continue
        p=c[:,0,:].astype(np.float32)
        for i in range(8,len(p)-8,3):
            x,y=p[i]
            if x<half+3 or y<half+3 or x>x1-x0-half-3 or y>y1-y0-half-3: continue
            d=p[i+6]-p[i-6]; n=np.array([-d[1],d[0]]); nn=np.linalg.norm(n)
            if nn<1e-6: continue
            n/=nn; xs=x0+x+n[0]*t; ys=y0+y+n[1]*t
            prof=map_coordinates(L,[ys,xs],order=1)
            # ocean side = where mask is ocean: the contour sits at the ocean edge; land side direction unknown -> use both
            lo=np.median(prof[:6]); hi=np.median(prof[-6:]); base=min(lo,hi); dip=base-prof.min()
            if dip<15: continue
            w=np.clip(base-prof,0,None).sum()*0.25/dip
            if w<6: W.append(w); D.append(dip)
    return (float(np.median(W)) if W else None, len(W))
if __name__=='__main__':
    import json
    R='assets/references/'
    for f,box in [('mal/0640.png',(0,260,120,576)),('mal/0250.png',(0,390,300,576)),('mal/0060.png',(0,200,150,576)),('ita/0100.png',(190,330,350,576)),('ita/0100.png',(330,330,576,576))]:
        w,n=coast_ink(cv2.imread(R+f),box); print('ref',f,box,'coast ink width px@576 =',None if w is None else round(w,2),'-> @1080',None if w is None else round(w*1.875,2),'n',n)
