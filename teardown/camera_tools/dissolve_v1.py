import json,numpy as np
T=json.load(open('trans.json'))
th={}
for c in T:
    if c['id'] not in th: th[c['id']]=np.load(f"th_{c['id']}.npy").astype(np.float32)
    a=th[c['id']]; f=int(round(c['t']*30))
    d=np.array([np.abs(a[i+1]-a[i]).mean() for i in range(max(0,f-10),min(len(a)-1,f+10))])
    base=np.median(d)
    ex=np.clip(d-base,0,None)
    ratio=ex.max()/(ex.sum()+1e-6); nsig=int((ex>0.35*ex.max()).sum())
    c['dratio']=float(ratio); c['dn']=nsig
    c['dis']= bool(ratio<0.38 and nsig>=4 and ex.max()>1.5)
n=sum(c['dis'] for c in T); print('dissolves',n)
for id in th: print(id,[round(c['t'],1) for c in T if c['id']==id and c['dis']])
json.dump(T,open('trans.json','w'))
