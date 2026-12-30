import sys, re, json, os
from PIL import Image, ImageDraw
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html=open(root+'/engine2/_fx_test.html').read()
K=1080/576
cases=re.findall(r"(\w+): \{ ref: '(\w+)', box: \[([\d, ]+)\]",html)
only=sys.argv[1:]
for name,ref,box in cases:
    if only and name not in only: continue
    f=root+f"/out/fx2/our_{name}.png"
    if not os.path.exists(f): continue
    b=[int(x) for x in box.split(',')]
    r=Image.open(f"{root}/assets/references/{ref[:3]}/{int(ref[3:]):04d}.png").convert('RGB').crop(b)
    r=r.resize((round(r.width*K),round(r.height*K)),Image.LANCZOS)
    o=Image.open(f).convert('RGB')
    S=Image.new('RGB',(r.width+o.width+8,r.height),(255,0,255)); S.paste(r,(0,0)); S.paste(o,(r.width+8,0))
    d=ImageDraw.Draw(S); d.text((6,4),f"REF {ref}",fill=(255,255,0)); d.text((r.width+14,4),"OURS",fill=(255,255,0))
    S.save(f"{root}/out/fx2/cmp_{name}.png"); print('cmp',name,S.size)
