# Coast vertex density per 100 px (ART.md section 4 method): ocean-mask contours, Douglas-Peucker eps 0.7/1/1.5/2.5 px @576.
import cv2, numpy as np, sys, json
OCEAN=np.array([0x7E,0x59,0x4B])  # BGR of #4B597E
def ocean_mask(img, tol=14):
    # allow vignette darkening: compare chroma-normalised
    f=img.astype(np.float32); d=np.abs(f-OCEAN*np.clip((f.sum(2,keepdims=True)/OCEAN.sum()),0.88,1.05)).max(2)
    return (d<tol).astype(np.uint8)*255
def measure(img, box, label, epss=(0.7,1.0,1.5,2.5)):
    x0,y0,x1,y1=box; m=ocean_mask(img)[y0:y1,x0:x1]
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
    cs,_=cv2.findContours(m,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE)
    res={}
    for e in epss:
        L=0;N=0
        for c in cs:
            if len(c)<8: continue
            # drop contour pixels on the crop border
            pts=c[:,0,:]; keep=(pts[:,0]>1)&(pts[:,0]<x1-x0-2)&(pts[:,1]>1)&(pts[:,1]<y1-y0-2)
            if keep.sum()<8: continue
            a=cv2.approxPolyDP(c,e,True); per=cv2.arcLength(c,True)
            # border-clipped contours: approximate by scaling
            frac=keep.mean(); L+=per*frac; N+=len(a)*frac
        res[e]=round(100*N/max(L,1),1)
    print(label, 'coast_len_px',round(L), 'verts/100px @eps', res); return res
if __name__=='__main__':
    pass
