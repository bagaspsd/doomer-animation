import json,numpy as np
allf=[];per={}
def wmed(v,w):
    o=np.argsort(v);v=np.array(v)[o];w=np.array(w)[o];c=np.cumsum(w);return v[np.searchsorted(c,c[-1]/2)]
for id in ['jar','japan','cashier','tickets','memory']:
    d=json.load(open(f'vp_{id}.json'))
    fs=[];ws=[]
    for r in d:
        for fov,w in r['fovs']:
            if 15<fov<120 and w>0.35: fs.append(fov);ws.append(w)
    per[id]=(len(fs),float(wmed(fs,ws)),np.percentile(fs,[10,25,75,90]).round(1).tolist())
    allf+=list(zip(fs,ws))
    print(id,per[id])
v=[a for a,b in allf];w=[b for a,b in allf]
print('all',len(v),wmed(v,w),np.percentile(v,[10,25,50,75,90]))
h,e=np.histogram(v,bins=range(15,125,10),weights=w);print(list(zip(e[:-1],h.round(0))))
