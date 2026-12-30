import cv2,sys,numpy as np
# usage: ita_strip.py out cols scale grid f1 f2 f3 ...
out=sys.argv[1];cols=int(sys.argv[2]);sc=float(sys.argv[3]);grid=int(sys.argv[4]);fs=[int(x) for x in sys.argv[5:]]
tiles=[]
for f in fs:
    im=cv2.imread('assets/references/ita/%04d.png'%f);S=int(576*sc);im=cv2.resize(im,(S,S),interpolation=cv2.INTER_AREA)
    if grid:
        for k in range(1,10):
            p=int(S*k/10);c=(255,255,255) if k==5 else (200,200,200)
            cv2.line(im,(p,0),(p,S),c,1);cv2.line(im,(0,p),(S,p),c,1)
            cv2.putText(im,str(k),(p+1,S-3),0,0.35,(0,255,255),1);cv2.putText(im,str(k),(1,p-1),0,0.35,(0,255,255),1)
    cv2.rectangle(im,(0,0),(S,16),(0,0,0),-1)
    cv2.putText(im,'f%d t=%.2fs'%(f,(f-1)/30),(3,12),0,0.45,(0,255,0),1)
    tiles.append(im)
while len(tiles)%cols:tiles.append(np.zeros_like(tiles[0]))
rows=[np.hstack(tiles[i:i+cols]) for i in range(0,len(tiles),cols)]
cv2.imwrite(out,np.vstack(rows))
