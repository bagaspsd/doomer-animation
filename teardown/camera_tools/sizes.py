import json,numpy as np
from collections import Counter
L={
'jar':'MS INS WS MS MS CU CU WS INS INS INS MS WS ECU CU CU WS MS EWS EWS EWS MS WS WS WS EWS EWS INS INS INS INS INS EWS EWS EWS WS EWS',
'cashier':'MS INS CU MS INS CU INS CU EWS WS WS MS EWS WS MS WS INS INS INS INS WS MS',
'japan':'CU CU MS INS WS MS WS INS INS MS WS INS ECU WS WS MS INS INS MS INS WS MS WS MS WS INS MS MS WS CU',
'tickets':'MS MS MS ECU EWS WS WS WS MS INS MS ECU INS WS MS EWS CU INS INS INS INS INS WS INS MS INS CU WS',
'memory':'MS INS MS EWS MS WS WS EWS WS WS MS EWS WS WS INS WS MS MS WS WS CU CU CU INS MS MS MS INS MS INS INS MS MS CU'}
ang={'jar':{'low':[1,2,6,8,9,10,14,15,17,31,32],'high':[20,26,27,28,29,30,36]},
 'cashier':{'low':[4,8,9],'high':[1,6,16,17,18,19]},
 'japan':{'low':[0,1,12,29],'high':[2,7,11,13,19]},
 'tickets':{'low':[5,26],'high':[9,17,18,19,20,21,23]},
 'memory':{'low':[3,7,11],'high':[12,23,27,29]}}
ordv={'ECU':0,'CU':1,'MS':2,'WS':3,'EWS':4,'INS':None}
tot=Counter();tr=Counter();angs=Counter();n=0
for id,s in L.items():
    s=s.split(); A=json.load(open('analysis.json'))[id]; assert len(s)==len(A['shots']),(id,len(s),len(A['shots']))
    tot.update(s); n+=len(s)
    for i in range(1,len(s)):
        a,b=s[i-1],s[i]
        if a=='INS' or b=='INS': tr['to/from insert' if b=='INS' else 'insert->']+=0; tr['involves insert']+=1; continue
        d=ordv[b]-ordv[a]; tr['same' if d==0 else ('step 1' if abs(d)==1 else 'jump>=2')]+=1; tr['wider' if d>0 else ('tighter' if d<0 else 'same2')]+=1
    for k,v in ang[id].items(): angs[k]+=len(v)
    angs['eye']+=len(s)-sum(len(v) for v in ang[id].values())
print({k:round(v/n*100,1) for k,v in tot.items()},n)
print(tr); print({k:round(v/n*100,1) for k,v in angs.items()})
json.dump(dict(sizes=L,angles=ang),open('labels.json','w'))
# run-lengths of consecutive same class and "sizes by position in video"
