import cv2,numpy as np,json
out=[]
for n in range(1,1184):
    im=cv2.imread('assets/references/ita/%04d.png'%n).astype(int)
    B,G,R=im[...,0],im[...,1],im[...,2]
    m=((R<30)&(G>90)&(G<135)&(B>40)&(B<85)).astype(np.uint8)
    m[:40]=0;m[520:]=0
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    k,l,st,ce=cv2.connectedComponentsWithStats(m)
    if k<2: out.append([n,None]);continue
    i=1+int(np.argmax(st[1:,4]))
    x,y,w,h,a=st[i]
    out.append([n,int(x),int(y),int(w),int(h),int(a)])
json.dump(out,open('study/ita_hero_green.json','w'))
