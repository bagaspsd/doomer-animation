import cv2,numpy as np,json,glob
N=1183
P='assets/references/ita/%04d.png'
prev=None;rows=[]
for n in range(1,N+1):
    im=cv2.imread(P%n);g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32)
    hsv=cv2.cvtColor(im,cv2.COLOR_BGR2HSV)
    d=0 if prev is None else float(np.abs(g-prev).mean())
    rows.append([n,d,float(g.mean()),float(hsv[...,1].mean()),*[float(x) for x in im.reshape(-1,3).mean(0)]])
    prev=g
json.dump(rows,open('study/ita_frames.json','w'))
