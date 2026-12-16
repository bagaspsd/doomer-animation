import json,sys,numpy as np
def load(id):
    d=json.load(open(f'm_{id}.json')); return np.array(d['rows'],float)
def detect(R):
    f,ad,hd,sc,tx,ty,rot,inl,n=R.T
    N=len(f)
    cuts=[]
    # hard cut: big absdiff spike relative to neighbours AND tracking failure / histogram jump
    med=np.median(ad)
    for i in range(1,N):
        loc=np.median(ad[max(0,i-8):i+9])
        if ad[i]>max(12,4*loc+4) and (hd[i]>0.18 or inl[i]<12):
            cuts.append(i)
    # merge adjacent
    out=[]
    for c in cuts:
        if out and c-out[-1]<=2: continue
        out.append(c)
    return out
if __name__=='__main__':
    for id in ['jar','japan','cashier','tickets','memory']:
        R=load(id); c=detect(R); print(id,len(R)/30,len(c),[round(x/30,2) for x in c])
