import json, os
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
r=json.load(open(root+'/out/fx2/cam_rows.json'))
fig,ax=plt.subplots(1,4,figsize=(18,4))
for a,(k,t) in zip(ax,[('whip','whip pan px/frame (MAL f973-981)'),('punch_zoom','punch zoom %/frame (MAL f340-344)'),('bell','bell zoom out %/frame (MAL f109-120)'),('dash','dash cam zoom %/frame (MAL f614-620)')]):
    a.plot(range(len(r[k]['ref'])),r[k]['ref'],'o-',label='measured'); a.plot(range(len(r[k]['ours'])),r[k]['ours'],'s--',label='ours'); a.set_title(t,fontsize=9); a.legend(); a.grid(alpha=.3); a.set_xlabel('frame')
plt.tight_layout(); plt.savefig(root+'/out/fx2/cam_envelope.png',dpi=90)
for k in ['whip','punch_zoom','bell','dash']:
    print(k,'ref ',[round(x,1) for x in r[k]['ref']]); print(k,'ours',[round(x,1) for x in r[k]['ours']])
print('follow max overshoot px',r['follow']['maxOvershoot'],'bell peak/mean',r['bellPeakMean'])
