import sys,json,numpy as np
sys.path.insert(0,'.')
from cuts import load
ids=['jar','japan','cashier','tickets','memory']
dur={}
out={}
def bounds(id):
    c=json.load(open(f'conf_{id}.json')); b=[]
    for e in c:
        ctl=max(1,min(e['y1'],e['y2']))
        if ((e['x']<=0.2*ctl or e['x']<=4) and e['s']>=0.10 and ctl>=12) or (e['x']<=3 and e['s']>=0.3): b.append(e['f'])
    return sorted(b)
def smooth(x,k):
    k=max(1,int(k)); 
    if k<2: return x
    p=np.pad(x,(k//2,k-1-k//2),mode='edge'); return np.convolve(p,np.ones(k)/k,'valid')
def main():
    res={}
    for id in ids:
        R=load(id); f,ad,hd,sc,tx,ty,rot,inl,n=R.T; N=len(f)
        b=bounds(id); edges=[0]+b+[N]
        shots=[]
        for a,z in zip(edges[:-1],edges[1:]):
            shots.append((a,z))
        L=np.array([(z-a)/30 for a,z in shots])
        # per-shot motion
        rows=[]
        for a,z in shots:
            a2,z2=a+5,z-2    # skip transition frames
            if z2-a2<12: rows.append(dict(a=a/30,len=(z-a)/30,kind='too short')); continue
            ls=np.log(np.clip(sc[a2:z2],0.8,1.25)); cs=np.cumsum(ls)   # cumulative log-zoom
            cx=np.cumsum(tx[a2:z2]); cy=np.cumsum(ty[a2:z2]); cr=np.cumsum(rot[a2:z2])
            T=(z2-a2)/30
            # trend (large-scale) vs handheld (residual)
            k=15
            rx=cx-smooth(cx,k); ry=cy-smooth(cy,k); rr=cr-smooth(cr,k); rs=cs-smooth(cs,k)
            okf=inl[a2:z2]>=15
            zoom_pct=(np.exp(cs[-1])-1)*100
            d=dict(a=a/30,len=(z-a)/30,zoom_total_pct=float(zoom_pct),zoom_rate_pct_s=float(zoom_pct/T),
                   pan_x=float(cx[-1]),pan_y=float(cy[-1]),pan_x_rate=float(cx[-1]/T),pan_y_rate=float(cy[-1]/T),roll_deg=float(np.degrees(cr[-1])),
                   hh_x=float(np.std(rx)*100),hh_y=float(np.std(ry)*100*0.5625),hh_roll_deg=float(np.degrees(np.std(rr))),hh_zoom=float(np.std(rs)*100),
                   track_ok=float(okf.mean()))
            # classify
            zr=abs(d['zoom_rate_pct_s']);pr=max(abs(d['pan_x_rate']),abs(d['pan_y_rate']))*100
            if zr>4 and zr>=pr*0.8: kind='push' if d['zoom_total_pct']>0 else 'pull'
            elif pr>6: kind='pan' if abs(d['pan_x_rate'])>=abs(d['pan_y_rate']) else 'tilt'
            else: kind='static/handheld'
            d['kind']=kind
            # ease fit data: normalized cumulative log zoom
            d['zoom_curve']=(cs/cs[-1]).tolist()[::3] if abs(cs[-1])>0.06 else None
            rows.append(d)
        res[id]=dict(shots=rows,bounds=[x/30 for x in b],dur=N/30,L=L.tolist())
        print(id,'dur %.1f shots %d cuts/min %.1f meanL %.2f medL %.2f p10 %.2f p90 %.2f'%(N/30,len(shots),(len(shots)-1)/(N/30)*60,L.mean(),np.median(L),np.percentile(L,10),np.percentile(L,90)))
        kinds={}
        for r in rows: kinds[r['kind']]=kinds.get(r['kind'],0)+1
        print('  kinds',kinds)
    json.dump(res,open('analysis.json','w'))

if __name__=="__main__": main()
