import sys,json,subprocess,numpy as np
from PIL import Image,ImageDraw
sys.path.insert(0,'.')
from analyze import bounds
id=sys.argv[1]; W,H=108,192
b=subprocess.run(['ffmpeg','-loglevel','error','-i',f'/home/user/ws/ref5/{id}/work/video.mp4','-vf',f'scale={W}:{H}','-pix_fmt','rgb24','-f','rawvideo','-'],capture_output=True).stdout
G=np.frombuffer(b,np.uint8).reshape(-1,H,W,3); N=len(G)
edges=[0]+bounds(id)+[N]
cols=12; n=len(edges)-1; rows=(n+cols-1)//cols
S=Image.new('RGB',(cols*W,rows*(H+2)))
d=ImageDraw.Draw(S)
for i,(a,z) in enumerate(zip(edges[:-1],edges[1:])):
    f=min(N-1,a+min(10,(z-a)//2+3))
    S.paste(Image.fromarray(G[f]),((i%cols)*W,(i//cols)*(H+2)))
    d.rectangle([(i%cols)*W,(i//cols)*(H+2),(i%cols)*W+40,(i//cols)*(H+2)+11],fill=(0,0,0))
    d.text(((i%cols)*W+2,(i//cols)*(H+2)),f"{i} {a/30:.1f}",fill=(255,255,0))
S.save(f'key_{id}.jpg',quality=85); print(id,n)
