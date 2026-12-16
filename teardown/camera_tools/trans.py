import json,numpy as np,sys
sys.path.insert(0,'.')
from cuts import load
from analyze import bounds
out={}
allc=[]
for id in ['jar','japan','cashier','tickets','memory']:
    R=load(id); f,ad,hd,sc,tx,ty,rot,inl,n=R.T; N=len(f)
    for c in bounds(id):
        lo,hi=max(1,c-9),min(N,c+10)
        seg=slice(lo,hi)
        okm=inl[seg]>=15
        mt=float(np.max(np.abs(tx[seg])[okm])) if okm.any() else 0
        mty=float(np.max(np.abs(ty[seg])[okm])) if okm.any() else 0
        ms=float(np.max(np.abs(np.log(np.clip(sc[seg],.7,1.4)))[okm])) if okm.any() else 0
        # blackout/failed frames count
        nfail=int((inl[seg]<8).sum()); pk=float(ad[seg].max())
        nel=int((ad[seg]>16).sum())
        if pk<15 and nfail>=3: kind='dissolve'
        elif nfail<=2 and (mt>0.05 or mty>0.04 or ms>0.05) : kind='whip/move'
        elif nfail>=3 and (mt>0.04 or mty>0.03 or ms>0.04): kind='whip/move'
        else: kind='hard cut'
        allc.append(dict(id=id,t=c/30,kind=kind,mt=mt,mty=mty,ms=ms,nfail=nfail,pk=pk,nel=nel))
from collections import Counter
print(Counter(c['kind'] for c in allc))
for id in ['jar','japan','cashier','tickets','memory']:
    print(id,Counter(c['kind'] for c in allc if c['id']==id))
json.dump(allc,open('trans.json','w'))
w=[c for c in allc if c['kind']=='whip/move']
print('whip: max |tx|/frame pct',np.percentile([c['mt'] for c in w],[25,50,75,90]).round(3),'max|dlogs|',np.percentile([c['ms'] for c in w],[25,50,75,90]).round(3),'nfail',np.percentile([c['nfail'] for c in w],[25,50,75]))
