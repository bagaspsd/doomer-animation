import sys,json,subprocess,numpy as np
from PIL import Image,ImageDraw
ids=['jar','japan','cashier','tickets','memory']
B={}
for id in ids:
    c=json.load(open(f'conf_{id}.json'))
    b=[]
    for e in c:
        ctl=max(1,min(e['y1'],e['y2']))
        if (e['x']<=0.2*ctl or e['x']<=4) and e['s']>=0.10 and ctl>=12: b.append(e)
    B[id]=b
    print(id,len(b),[round(e['t'],2) for e in b])
json.dump(B,open('bounds_v0.json','w'))
