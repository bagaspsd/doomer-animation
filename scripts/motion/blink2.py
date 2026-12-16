import cv2,numpy as np,sys,json
def pairs(g):
    m=(g<85).astype(np.uint8)
    n,lbl,st,cen=cv2.connectedComponentsWithStats(m,connectivity=8)
    L=[]
    for k in range(1,n):
        x,y,w,h,a=st[k]
        if 14<=w<=80 and 2<=h<=10 and w/h>=3.2 and a/(w*h)>0.6:L.append((cen[k][0],cen[k][1],w))
    P=[]
    for i in range(len(L)):
        for j in range(i+1,len(L)):
            a,b=L[i],L[j]
            if abs(a[1]-b[1])<=3 and 36<=abs(a[0]-b[0])<=150 and 0.6<a[2]/b[2]<1.6:P.append(((a[0]+b[0])/2,(a[1]+b[1])/2,abs(a[0]-b[0])))
    return P
def scan(path,out,start=0,end=None):
    cap=cv2.VideoCapture(path);F=[];i=0
    while True:
        ok,f=cap.read()
        if not ok:break
        F.append(pairs(cv2.cvtColor(cv2.resize(f,(540,960),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)))
    N=len(F);ev=[]
    def near(p,lst,tol=10):return any(abs(p[0]-q[0])<tol*2 and abs(p[1]-q[1])<tol for q in lst)
    i=1
    while i<N-1:
        new=[p for p in F[i] if not near(p,F[i-1])]
        if new:
            p=new[0];L=1
            while i+L<N and near(p,F[i+L],14):L+=1
            if L<=4 and i+L<N-1 and not near(p,F[i+L+1] if i+L+1<N else [],14) and i+L<N and not near(p,F[i+L],14):
                ev.append((i,L,round(p[0]),round(p[1])))
            i+=L
        else:i+=1
    json.dump(ev,open(out,'w'));return ev
if __name__=='__main__':
    ev=scan(sys.argv[1],sys.argv[2]);print(len(ev));print(ev)
