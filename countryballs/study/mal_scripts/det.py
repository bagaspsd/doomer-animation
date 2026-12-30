from h import *
import sys
def comps(im,thr=50):
    ink=(im.max(axis=2)<thr).astype(np.uint8)
    ink=cv2.dilate(ink,np.ones((2,2),np.uint8))
    return cv2.connectedComponentsWithStats((1-ink).astype(np.uint8),connectivity=4)
def classify(im,hsv,lab,l,x,y,w,h):
    m=(lab[y:y+h,x:x+w]==l)
    H=hsv[y:y+h,x:x+w];B=im[y:y+h,x:x+w].astype(int)
    b,g,r=B[...,0],B[...,1],B[...,2]
    N=m.sum()
    red=m&(r>150)&(g<80)&(b<80)
    navy=m&(b>r+35)&(r<70)&(g<80)
    blue2=m&(b>r+40)&(b>110)&(r<90)&(g>40)   # dutch blue
    green=m&(g>r+10)&(g>b+10)&(g>70)&(r<120)
    yel=m&(r>220)&(g>185)&(b<90)
    white=m&(r>215)&(g>215)&(b>215)
    rf,nf,gf,yf,wf=[a.sum()/N for a in (red,navy,green,yel,white)]
    # row bands for dutch
    def band(a,b_):
        s=m[int(h*a):int(h*b_)]; Bs=B[int(h*a):int(h*b_)][s]
        return Bs.mean(0)[::-1] if len(Bs) else np.zeros(3)
    top,mid,bot=band(.15,.3),band(.42,.58),band(.72,.88)
    if gf>0.04 and rf>0.2: return 'PT',(rf,nf,gf,yf,wf)
    if top[0]>140 and top[1]<90 and bot[2]>100 and bot[0]<90 and wf>0.1 and yf<0.002: return 'NL',(rf,nf,gf,yf,wf)
    if nf>0.04 and yf>0.004 and rf>0.12: return 'MY',(rf,nf,gf,yf,wf)
    if nf>0.08 and rf>0.04 and wf>0.2: return 'UK?',(rf,nf,gf,yf,wf)
    if rf>0.1 and wf>0.3 and nf<0.02: return 'SG',(rf,nf,gf,yf,wf)
    return '?',(rf,nf,gf,yf,wf)
def detect(f,amin=1800):
    im=fr(f);hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
    n,lab,st,cen=comps(im);res=[]
    for l in range(1,n):
        x,y,w,h,a=st[l]
        if a<amin or w>420 or h>420 or w<25 or h<25: continue
        if a/(w*h)<0.38: continue
        k,fr_=classify(im,hsv,lab,l,x,y,w,h)
        res.append(dict(k=k,x=int(x),y=int(y),w=int(w),h=int(h),a=int(a),cx=round(float(cen[l][0]),1),cy=round(float(cen[l][1]),1),edge=bool(x<=1 or y<=1 or x+w>=575 or y+h>=575),fr=[round(float(v),3) for v in fr_]))
    return res
if __name__=='__main__':
    a,b=int(sys.argv[1]),int(sys.argv[2]);out={}
    for f in range(a,b+1):out[f]=detect(f)
    json.dump(out,open(f'det_{a}_{b}.json','w'))
