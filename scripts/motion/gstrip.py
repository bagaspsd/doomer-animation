import sys,cv2,numpy as np
sys.path.insert(0,'.')
from tracklib import read_frames
def gs(video,f0,f1,step,box,out,cols=8,w=190,grid=50):
    x0,y0,x1,y1=box;fr=read_frames(f'/home/user/ws/r13/ref/{video}.mp4',f0,f1,sc=1.0);tiles=[]
    for i in range(0,len(fr),step):
        c=fr[i][y0:y1,x0:x1].copy();s=w/c.shape[1];c=cv2.resize(c,(w,int(c.shape[0]*s)),interpolation=cv2.INTER_AREA)
        for gx in range(0,x1-x0,grid):
            X=int(gx*s);cv2.line(c,(X,0),(X,c.shape[0]),(0,0,255),1)
        for gy in range(0,y1-y0,grid):
            Y=int(gy*s);cv2.line(c,(0,Y),(c.shape[1],Y),(0,160,255),1)
        cv2.putText(c,str(f0+i),(2,12),0,0.45,(0,0,0),2);cv2.putText(c,str(f0+i),(2,12),0,0.45,(0,255,255),1);tiles.append(c)
    while len(tiles)%cols:tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(out,np.vstack([np.hstack(tiles[k:k+cols]) for k in range(0,len(tiles),cols)]),[cv2.IMWRITE_JPEG_QUALITY,90])
if __name__=='__main__':
    a=sys.argv;gs(a[1],int(a[2]),int(a[3]),int(a[4]),tuple(map(int,a[5].split(','))),a[6],int(a[7]),int(a[8]))
