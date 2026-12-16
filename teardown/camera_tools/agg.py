import json,numpy as np
A=json.load(open('analysis.json'))
rows=[(id,r) for id in A for r in A[id]['shots'] if 'zoom_rate_pct_s' in r]
def pct(v,p=(10,25,50,75,90)): return np.percentile(v,p).round(2).tolist()
push=[r for id,r in rows if r['kind']=='push']; pull=[r for id,r in rows if r['kind']=='pull']
print('n shots',len(rows),'push',len(push),'pull',len(pull))
print('push rate %/s',pct([r['zoom_rate_pct_s'] for r in push]),'total %',pct([r['zoom_total_pct'] for r in push]),'len',pct([r['len'] for r in push]))
print('pull rate %/s',pct([r['zoom_rate_pct_s'] for r in pull]),'total %',pct([r['zoom_total_pct'] for r in pull]))
for k in ['hh_x','hh_y','hh_roll_deg','hh_zoom']: print(k,pct([r[k] for id,r in rows]))
pans=[r for id,r in rows if r['kind'] in('pan','tilt')]
print('pan n',len(pans),'rate %w/s',pct([max(abs(r['pan_x_rate']),abs(r['pan_y_rate']))*100 for r in pans]),'len',pct([r['len'] for r in pans]))
print('static frac',np.mean([r['kind']=='static/handheld' for id,r in rows]))
# length by kind
for k in ['push','pull','pan','tilt','static/handheld']:
    v=[r['len'] for id,r in rows if r['kind']==k]; 
    if v: print(k,len(v),pct(v))
# easing curves: resample to 21 pts
cur=[]
for id,r in rows:
    if r['kind'] in('push','pull') and r.get('zoom_curve') and abs(r['zoom_total_pct'])>10 and r['len']>1.2:
        c=np.array(r['zoom_curve']); x=np.linspace(0,1,len(c)); cur.append(np.interp(np.linspace(0,1,21),x,c))
cur=np.array(cur); print('curves',len(cur))
m=np.median(cur,0); print('median curve',m.round(2).tolist()); print('mean curve',cur.mean(0).round(2).tolist())
# velocity profile: first-third/mid/last-third shares
v=np.diff(cur,axis=1); th=[v[:,:7].sum(1),v[:,7:14].sum(1),v[:,14:].sum(1)]
print('share of zoom in thirds',[round(float(np.median(t)),2) for t in th])
# fit models
x=np.linspace(0,1,21)
def bez(p1x,p1y,p2x,p2y,x):
    t=np.linspace(0,1,2001); bx=3*(1-t)**2*t*p1x+3*(1-t)*t**2*p2x+t**3; by=3*(1-t)**2*t*p1y+3*(1-t)*t**2*p2y+t**3
    return np.interp(x,bx,by)
best=None
for p1x in np.arange(0,1.01,0.1):
  for p1y in np.arange(0,1.01,0.1):
    for p2x in np.arange(0,1.01,0.1):
      for p2y in np.arange(0,1.21,0.1):
        e=((bez(p1x,p1y,p2x,p2y,x)-m)**2).sum()
        if best is None or e<best[0]: best=(e,p1x,p1y,p2x,p2y)
print('bezier fit to median',best)
for name,f in [('linear',x),('sine io',0.5-0.5*np.cos(np.pi*x)),('cubic io',np.where(x<.5,4*x**3,1-(-2*x+2)**3/2)),('out cubic',1-(1-x)**3),('in cubic',x**3),('out quad',1-(1-x)**2)]:
    print(name,round(float(((f-m)**2).sum()),4))
print('---- clustering')
e1=cur[:,7]; l1=1-cur[:,14]   # progress at 1/3, remaining at 2/3
cls=[]
for c in cur:
    a,b=c[7],1-c[14]
    cls.append('ease-out' if a>0.45 else ('ease-in' if b>0.45 else ('s-curve' if a<0.28 and b<0.28 else 'linear')))
from collections import Counter
print(Counter(cls))
for k in set(cls):
    mm=np.median(cur[[i for i,c in enumerate(cls) if c==k]],0); print(k,mm.round(2).tolist())
    # bezier fit
    best=None
    for p1x in np.arange(0,1.01,0.1):
      for p1y in np.arange(0,1.01,0.1):
        for p2x in np.arange(0,1.01,0.1):
          for p2y in np.arange(0,1.21,0.1):
            e=((bez(p1x,p1y,p2x,p2y,x)-mm)**2).sum()
            if best is None or e<best[0]: best=(round(float(e),4),round(p1x,1),round(p1y,1),round(p2x,1),round(p2y,1))
    print('  bezier',best)
