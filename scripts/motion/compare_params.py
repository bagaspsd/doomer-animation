#!/usr/bin/env python3
"""compare_params.py - PASS/FAIL of a render against docs/motion/anim_params.json rules.
usage: compare_params.py [--metrics out/run.json] ; values from the render come from char_metrics.py JSON (measured) plus the
animation constants of the film code (listed in CODE below with their source lines). Edit CODE when the film changes."""
import json,sys,os
here=os.path.dirname(os.path.abspath(__file__));P=json.load(open(os.path.join(here,'../../docs/motion/anim_params.json')))
rules={r['id']:r for r in P['rules_for_compare']}
# constants of src/films/titanic2/film_motion.ts + chars.ts (round 13 test)
CODE={'R1':3.07,'R2':0.42,'R12':1.28,'R4':None,
 'R5':{'squash/brake f=7':7,'take stretch f=6':6,'arm point f=4.2':4.2,'arm back f=3.2':3.2,'eye pop f=3.5':3.5,'head gaze f=3':3},
 'R6':{'squash/brake z=0.32':0.32,'take z=0.35':0.35,'arm point z=0.42':0.42,'gaze z=0.6-0.7':0.65},
 'R7':{'brake squash':0.24,'take squash':-0.2,'run squash':0.03},
 'R8':{'blink closed frames@30 (0.14 s smooth, lid>0.8 ~0.03 s)':1},
 'R9':{'blink mean interval s (persona 2.6-4.6)':2.6},
 'R11':{'run lean at cruise 0.15 rad':8.6,'run lean peak accel (0.15+0.016*6.9 rad)':14.9}}
CODE['R13']={'point raise (arm up in 3 frames @60fps = 0.05 s; film_motion springTo f4.2 z0.42)':0.05,'head kick move (mt10 f166,f194: 4 frames @60)':0.067}
CODE['R14']={'point hold s (f294-330)':0.6,'point drop s (f333-345)':0.2}
meas=None
if len(sys.argv)>2 and sys.argv[1]=='--metrics':meas=json.load(open(sys.argv[2]))['metrics']
rows=[]
def chk(id,label,v):
    t=rules[id]['tol'];ok=t[0]<=v<=t[1];rows.append((id,rules[id]['rule'],label,v,t,'PASS' if ok else 'FAIL'))
chk('R1','lookout run 2.3 m/s / 1.5 m stride *2',CODE['R1']);chk('R2','0.75 m step / 1.8 m',CODE['R2']);chk('R12','2.3 m/s / 1.8 m',CODE['R12'])
for k,v in CODE['R5'].items():chk('R5',k,v)
for k,v in CODE['R6'].items():chk('R6',k,v)
for k,v in CODE['R7'].items():chk('R7',k,v)
for k,v in CODE['R8'].items():chk('R8',k,v)
for k,v in CODE['R9'].items():chk('R9',k,v)
for k,v in CODE['R11'].items():chk('R11',k,v)
for k,v in CODE['R13'].items():chk('R13',k,v)
for k,v in CODE['R14'].items():chk('R14',k,v)
if meas:
    chk('R3','measured bob p2p Hw',meas['bob_p2p_Hw'])
    chk('R11','measured |lean| mean deg',abs(meas.get('lean_deg_mean',0)))
for r in rows:print('%-4s %-44s %-52s %7.3f  tol %s  %s'%(r[0],r[1][:44],r[2][:52],r[3],r[4],r[5]))
