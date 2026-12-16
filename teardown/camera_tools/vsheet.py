import sys,json,subprocess,numpy as np
from PIL import Image,ImageDraw
sys.path.insert(0,'.')
ids=['jar','japan','cashier','tickets','memory']
B=json.load(open('bounds_v0.json'))
W,H=72,128
for id in ids:
    c=json.load(open(f'conf_{id}.json'))
    inb={e['f'] for e in B[id]}
    amb=[e for e in c if e['f'] not in inb and e['s']>=0.12 and e['x']<=0.6*max(1,min(e['y1'],e['y2']))]
    b=subprocess.run(['ffmpeg','-loglevel','error','-i',f'/home/user/ws/ref5/{id}/work/video.mp4','-vf',f'scale={W}:{H}','-pix_fmt','rgb24','-f','rawvideo','-'],capture_output=True).stdout
    G=np.frombuffer(b,np.uint8).reshape(-1,H,W,3); N=len(G)
    items=[(e,'IN') for e in B[id]]+[(e,'?') for e in amb]
    items.sort(key=lambda x:x[0]['f'])
    per=24
    for s in range(0,len(items),per):
        chunk=items[s:s+per]
        rows=(len(chunk)+2)//3
        S=Image.new('RGB',(3*4*W+2*6,rows*(H+14)),(30,30,30))
        d=ImageDraw.Draw(S)
        for k,(e,tag) in enumerate(chunk):
            x0=(k%3)*(4*W+6); y0=(k//3)*(H+14)
            for j,off in enumerate((-6,-2,2,6)):
                f=min(max(e['f']+off,0),N-1)
                S.paste(Image.fromarray(G[f]),(x0+j*W,y0+14))
            d.text((x0+2,y0+1),f"{id} {e['t']:.2f} {tag} s={e['s']:.2f} x={e['x']}/{e['y1']}/{e['y2']}",fill=(255,255,0))
        S.save(f'vs_{id}_{s//per}.jpg',quality=85)
    print(id,len(items),len(amb))
