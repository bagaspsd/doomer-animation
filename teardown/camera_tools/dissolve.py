import json,numpy as np
T=json.load(open('trans.json'))
th={}
for c in T:
    if c['id'] not in th: th[c['id']]=np.load(f"th_{c['id']}.npy").astype(np.float32)
    a=th[c['id']]; f=int(round(c['t']*30)); N=len(a)
    best=None; nb=0; span=[]
    for k in range(max(9,f-8),min(N-9,f+9)):
        # candidate end frames: before dissolve and after, searching +-
        pass
    # scene A = frame f-9, scene B = frame f+9 (dissolves last <=0.5s)
    A=a[max(0,f-10)];B=a[min(N-1,f+10)]
    if np.abs(A-B).mean()<12: c['dis2']=False; c['alpha']=[]; continue
    al=[];ok=0
    for k in range(max(0,f-9),min(N,f+10)):
        F=a[k]; 
        # best alpha
        D=B-A; alpha=float(np.clip(((F-A)*D).sum()/((D*D).sum()+1e-6),0,1))
        e_blend=np.abs(F-(A+alpha*D)).mean(); e_cut=min(np.abs(F-A).mean(),np.abs(F-B).mean())
        al.append(round(alpha,2))
        if 0.12<alpha<0.88 and e_blend<0.55*e_cut: ok+=1
    c['dis2']=ok>=2; c['alpha']=al; c['nblend']=ok
n=sum(c['dis2'] for c in T); print('dissolves',n,'of',len(T))
for id in th: print(id,[ (round(c['t'],1),c['nblend']) for c in T if c['id']==id and c['dis2']])
json.dump(T,open('trans.json','w'))
