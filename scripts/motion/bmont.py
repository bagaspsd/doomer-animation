import cv2,numpy as np,json,sys
def mont(name,ev,out,per=22,w=150):
    S='/tmp/claude-0/s/366678236081/scratchpad/fr/'+name+'/'
    rows=[]
    for (i,L,x,y,sep) in ev:
        tiles=[]
        for fr in range(i-1,i+L+1+(0)):
            if len(tiles)>=6:break
            im=cv2.imread(f'{S}{fr+1:05d}.jpg')
            if im is None:im=np.zeros((640,360,3),np.uint8)
            cx,cy=int(x*2/3),int(y*2/3);hw=75;hh=38
            c=im[max(cy-hh,0):cy+hh,max(cx-hw,0):cx+hw];c=cv2.resize(c,(w,int(w*0.5)))
            cv2.putText(c,str(fr),(2,10),0,0.35,(0,255,255),1);tiles.append(c)
        while len(tiles)<6:tiles.append(np.zeros_like(tiles[0]))
        r=np.hstack(tiles);cv2.putText(r,f'{i} L{L}',(w*5-40,w//2-3),0,0.4,(0,255,0),1);rows.append(r)
    for k in range(0,len(rows),per):
        cv2.imwrite(out.replace('.jpg',f'_{k//per}.jpg'),np.vstack(rows[k:k+per]),[cv2.IMWRITE_JPEG_QUALITY,85])
if __name__=='__main__':
    ev=json.load(open(sys.argv[2]));mont(sys.argv[1],ev,sys.argv[3])
