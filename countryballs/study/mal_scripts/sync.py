import numpy as np,json
bass=np.load('on_bass.npy');mid=np.load('on_mid.npy');full=np.load('on_full.npy')
ev={ # frame: label
5:'subtitle ONE FOR ME pop',69:'subtitle AND ONE FOR ME swap',109:'subtitle off + zoom-out start',114:'zoom-out peak (cam)',115:'UK lands (squash)',119:'subtitle MALAYSIA! pop',
150:'subtitle HUH? pop',165:'subtitle I WANT pop',177:'subtitle MY COLONY BACK pop',217:'Dutch slides in/lands',216:'subtitle YOUR COLONY? pop',249:'subtitle I HAD IT pop',264:'subtitle BEFORE YOU! pop',
287:'Portugal lands',340:'cam punch-in (I\'M NOBODY\'S)',390:'cam zoom-out snap',396:'triple stab impact',399:'land recolour blob',
431:'dark power-up start',441:'dark reached',451:'subtitle GET UP, MALAYSIA pop',490:'subtitle YOU ARE THE TIGER pop',508:'hero eyes open (first sliver)',525:'subtitle OF ASIA pop',
551:'hero upright snap/flash',555:'brightness flash',567:'hard cut to title card',591:'card text swap MALAYSIA->BOLEH',607:'hard cut to fight + flash',
616:'cam punch (dash into PT)',622:'clash ring #1',636:'cam punch (PT thrust)',668:'cam punch (zoom-out)',677:'cam punch',706:'hero landing ring+crack',748:'ring impact on NL',751:'NL knocked to camera (hard cut)',770:'cam pan whip after NL close-up',
804:'slash+clash UK',811:'clash ring UK',825:'cam punch',846:'cam whip (hero launched)',865:'cam pan',887:'cam zoom-out punch',892:'cam punch',912:'cam punch',919:'ring (hero lands on UK)',
962:'hat pop (UK top hat)',974:'cam whip (UK launched)',987:'cam punch ring UK',1015:'hard cut to aftermath',1020:'subtitle SORRY, MALAYSIA pop',1060:'subtitle AND DON\'T TOUCH pop',1118:'subtitle CAN I COME BACK pop',1179:'end zoom punch'}
out=[]
def near(arr,t):
    j=np.abs(arr-t).argmin();return arr[j],(t-arr[j])*1000
for f,l in sorted(ev.items()):
    t=(f-1)/30
    row=[f,round(t,2),l]
    for nm,a in (('bass',bass),('mid',mid),('any',full)):
        ta,o=near(a,t);row+= [round(float(ta),3),round(float(o))]
    out.append(row)
json.dump(out,open('sync_rows.json','w'))
for r in out:print(r)
tt=np.array([(f-1)/30 for f in ev])
def stat(a,tt):
    o=np.array([abs(near(a,x)[1]) for x in tt]);return (np.median(o),(o<=33).mean(),(o<=50).mean(),(o<=100).mean())
rng=np.random.default_rng(0)
for nm,a in (('bass',bass),('mid',mid),('any',full)):
    s=stat(a,tt)
    base=np.array([stat(a,rng.uniform(0.5,39,len(tt))) for _ in range(500)]).mean(0)
    print(nm,'events: median|off| %.0f ms, <=33ms %.0f%%, <=50ms %.0f%%, <=100ms %.0f%%'%(s[0],s[1]*100,s[2]*100,s[3]*100),'| random-time baseline: %.0f ms, %.0f%%, %.0f%%, %.0f%%'%(base[0],base[1]*100,base[2]*100,base[3]*100))
# signed offsets for 'big' events only
big=[f for f in ev if ('cut' in ev[f] or 'ring' in ev[f] or 'punch' in ev[f] or 'flash' in ev[f] or 'dark' in ev[f] or 'impact' in ev[f])]
tt=np.array([(f-1)/30 for f in big])
for nm,a in (('bass',bass),('mid',mid),('any',full)):
    o=np.array([near(a,x)[1] for x in tt]);print('BIG',nm,'signed median',np.median(o).round(0),'median abs',np.median(np.abs(o)).round(0),'<=50ms',(np.abs(o)<=50).mean().round(2),'n',len(o))
# beat grid fit
P=60/129.2
best=max(((np.exp(-0.5*((((bass-off)+P/2)%P-P/2)/0.025)**2).sum(),off) for off in np.arange(0,P,0.005)))
print('beat grid offset (kick-fit) %.3f s period %.4f'%(best[1],P))
off=best[1]
g=lambda t:(((t-off)+P/2)%P-P/2)*1000
for f in [431,555,567,607,1015]:print(f,'offset from grid ms',round(g((f-1)/30)))
