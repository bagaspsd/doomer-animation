import json,subprocess,sys,os
from PIL import Image,ImageDraw
G=['relax','rim','grip','fist','point','open','thumb','hip','face']
out=sys.argv[1]; view=int(sys.argv[2]); sleeve=sys.argv[3] if sys.argv[3]!='none' else None; rot=float(sys.argv[4]); name=sys.argv[5]
cols=[('wojak',-1),('wojak',1),('npc',-1),('npc',1)]
specs=[]
for gi,g in enumerate(G):
    for ci,(k,s) in enumerate(cols):
        sl=sleeve if sleeve and k=='wojak' else ('#1a1a20' if sleeve else None)
        specs.append([f'{gi}_{ci}',[k,s,g,view,sl,rot]])
subprocess.check_call(['node','scripts/char/preview_hands/run.mjs',out+'/cells',json.dumps(specs)])
W,H=300,470
im=Image.new('RGB',(W*4,H*len(G)),'white'); d=ImageDraw.Draw(im)
for gi,g in enumerate(G):
    for ci in range(4):
        im.paste(Image.open(f'{out}/cells/{gi}_{ci}.png'),(ci*W,gi*H))
    d.text((6,gi*H+4),g,fill='red')
im.save(f'{out}/{name}.png'); print(im.size)
