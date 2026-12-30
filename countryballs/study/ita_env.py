import json,numpy as np,cv2
c=json.load(open('study/cam_ita.json'));d={int(r[0]):r for r in c}
def run(a,b,ref):
    # viewport of frame k expressed in frame `ref` coords. M_k maps prev->cur : cur = s*prev+t (crop coords)
    H=np.eye(3);vp={ref:None};out={}
    Hs={ref:np.eye(3)}
    cur=np.eye(3)  # maps frame ref coords -> frame k coords
    for k in range(ref+1,b+1):
        _,s,tx,ty,inl,*_=d[k]
        M=np.array([[s,0,tx],[0,s,ty],[0,0,1]])
        cur=M@cur
        Hs[k]=cur
    res={}
    for k,Hk in Hs.items():
        inv=np.linalg.inv(Hk)
        pts=np.array([[0,0,1],[576,0,1],[576,480,1],[0,480,1]],float).T
        q=(inv@pts)[:2].T
        res[k]=q
    return res
res=run(664,1028,664)
allp=np.vstack(list(res.values()))
print('envelope in f664 crop coords x:%.0f..%.0f y:%.0f..%.0f ; f664 viewport 0..576 x 0..480'%(allp[:,0].min(),allp[:,0].max(),allp[:,1].min(),allp[:,1].max()))
for k in range(664,1029,30):
    q=res[k];print(k,'center (%.0f,%.0f) width %.0f'%(q[:,0].mean(),q[:,1].mean(),np.hypot(*(q[1]-q[0]))))
json.dump({k:v.tolist() for k,v in res.items()},open('study/ita_env.json','w'))
