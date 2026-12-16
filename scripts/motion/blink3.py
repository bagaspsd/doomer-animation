import cv2,numpy as np,sys,json
from blink2 import pairs
def blobs_near(g,x,y,r=14):
    x0,x1,y0,y1=int(x-r*2),int(x+r*2),int(y-r),int(y+r)
    c=g[max(y0,0):y1,max(x0,0):x1]
    return (c<85).sum()
def scan(path,out):
    cap=cv2.VideoCapture(path);G=[];F=[]
    while True:
        ok,f=cap.read()
        if not ok:break
        g=cv2.cvtColor(cv2.resize(f,(540,960),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY);G.append(g);F.append(pairs(g))
    N=len(G);ev=[]
    def near(p,lst,tol=10):return any(abs(p[0]-q[0])<tol*2 and abs(p[1]-q[1])<tol for q in lst)
    i=2
    while i<N-5:
        new=[p for p in F[i] if not near(p,F[i-1]) and not near(p,F[i-2])]
        done=False
        for p in new:
            L=1
            while i+L<N-4 and near(p,F[i+L],14):L+=1
            if L>4:continue
            if near(p,F[i+L],14) or near(p,F[i+L+1],14):continue
            sep=p[2]
            # open eyes before and after: dark pixels near both eye positions, not a line
            ok=True
            for fr in (i-1,i+L):
                for sx in (-sep/2,sep/2):
                    if blobs_near(G[fr],p[0]+sx,p[1],12)<25:ok=False
            # skin bright around
            c=G[i][max(int(p[1])-30,0):int(p[1])+30,max(int(p[0]-sep),0):int(p[0]+sep)]
            nd=c[c>110]
            if (c>110).mean()<0.7 or nd.size==0 or nd.std()>20:ok=False
            if ok:ev.append((i,L,round(p[0]),round(p[1]),round(sep)));done=True;break
        i+=(L if done else 1)
    json.dump(ev,open(out,'w'));return ev
if __name__=='__main__':
    ev=scan(sys.argv[1],sys.argv[2]);print(len(ev),ev)
