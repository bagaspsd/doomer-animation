import sys,json,cv2,numpy as np
sys.path.insert(0,'/home/user/coup-short/scripts/motion')
import char_metrics as cm
W=[('japan',416,(330,708,750,1050)),('jar',753,(312,708,660,1008)),('lottery',1,(360,720,720,1080)),('lottery',774,(330,630,660,900)),('memory',1641,(690,648,990,900)),('memory',2020,(270,870,660,1200)),('memory',1797,(60,160,960,1090)),('memory',2166,(300,510,1080,1200)),('rail',821,(420,510,720,810)),('rail',1383,(510,150,840,540)),('japan',819,(450,840,660,1050))]
C=json.load(open('out/idle_cands.json'));fr_len={(r['video'],r['start']):r['frames'] for r in C}
res=[];tiles=[]
for v,s,hb in W:
    n=fr_len[(v,s)];f1=s+n-1;seed=s+n//2
    fr,fps=cm.read_frames(f'/home/user/ws/r13/ref/{v}.mp4',s,f1,0.5);si=seed-s
    hb2=tuple(q*0.5 for q in hb);w=hb2[2]-hb2[0];h=hb2[3]-hb2[1]
    tb=(hb2[0]+0.1*w,hb2[3]+0.04*h,hb2[2]-0.1*w,hb2[3]+0.55*h)
    try:
        H=cm.track(fr,hb2,si,'csrt');T=cm.track(fr,tb,si,'csrt')
    except Exception as e:print(v,s,e);continue
    Hw=H['w'][si]
    rx=(H['cx']-T['cx'])/Hw;ry=(H['cy']-T['cy'])/Hw
    sp=np.hypot(np.gradient(rx),np.gradient(ry))*fps
    # frame-to-frame relative displacement in px(full) : below 0.5 px counts still
    d=np.hypot(np.diff(rx),np.diff(ry))*Hw*2
    dr=np.hypot(rx-np.median(rx),ry-np.median(ry))
    res.append(dict(video=v,start=s,frames=n,head_w_px=float(Hw*2),still_speed_lt0p25=float((sp<0.25).mean()),still_lt1px=float((d<1.0).mean()),drift_rms_Hw=float(np.sqrt((dr**2).mean())),drift_p2p_Hw=float(max(np.ptp(rx),np.ptp(ry)))))
    im=fr[si].copy()
    for B,c in ((H,(0,0,255)),(T,(0,255,0))):
        x,y,ww,hh=B['cx'][si],B['cy'][si],B['w'][si],B['h'][si];cv2.rectangle(im,(int(x-ww/2),int(y-hh/2)),(int(x+ww/2),int(y+hh/2)),c,2)
    cv2.putText(im,f'{v}{s}',(4,20),0,0.7,(0,255,255),2);tiles.append(cv2.resize(im,(180,320)))
while len(tiles)%6:tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite('/tmp/claude-0/s/366678236081/scratchpad/idle6.jpg',np.vstack([np.hstack(tiles[i:i+6]) for i in range(0,len(tiles),6)]))
json.dump(res,open('out/idle_ht.json','w'),indent=1)
for r in res:print(r['video'],r['start'],r['frames'],'head px',round(r['head_w_px']),'still(<0.25Hw/s)',round(r['still_speed_lt0p25'],2),'still<1px',round(r['still_lt1px'],2),'drift rms Hw',round(r['drift_rms_Hw'],4),'p2p',round(r['drift_p2p_Hw'],3))
