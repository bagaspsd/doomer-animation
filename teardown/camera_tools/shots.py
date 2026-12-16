import sys; sys.path.insert(0,'/home/user/ws/r8_camera/work/an')
import numpy as np, json
def hist(a):  # a: (N,H,W,3) -> (N,512) normalised
    q=(a//32).astype(np.int32); idx=q[...,0]*64+q[...,1]*8+q[...,2]
    N=len(a); h=np.zeros((N,512),np.float32)
    for i in range(N): h[i]=np.bincount(idx[i].ravel(),minlength=512)
    return h/h.sum(1,keepdims=True)
def score(id):
    a=np.load(f'th_{id}.npy'); N=len(a)
    h=hist(a)
    s=np.zeros(N); 
    for i in range(N):
        a0=max(0,i-12); a1=max(0,i-3); b0=min(N,i+3); b1=min(N,i+13)
        if a1-a0<3 or b1-b0<3: continue
        hb=h[a0:a1].mean(0); ha=h[b0:b1].mean(0)
        s[i]=0.5*np.abs(hb-ha).sum()  # total-variation distance 0..1
    return a,h,s
def peaks(s,thr,gap=10):
    idx=[i for i in range(1,len(s)-1) if s[i]>=thr and s[i]>=s[i-1] and s[i]>=s[i+1]]
    out=[]
    for i in sorted(idx,key=lambda i:-s[i]):
        if all(abs(i-j)>gap for j in out): out.append(i)
    return sorted(out)
if __name__=='__main__':
    for id in sys.argv[1:]:
        a,h,s=score(id); np.save(f'sc_{id}.npy',s)
        p=peaks(s,0.12); print(id,len(a)/30,len(p),[f"{i/30:.2f}" for i in p])
