import json,sys,numpy as np
nm=sys.argv[1];rows=json.load(open(f'study/cam_{nm}.json'));fps=30.0
a=np.array(rows,float);f=a[:,0];s=a[:,1];tx=a[:,2];ty=a[:,3];inl=a[:,4];d=a[:,5];br=a[:,6]
print('== ',nm,'frames',len(a))
# cuts: big diff + inlier collapse
cuts=[int(f[i]) for i in range(len(a)) if d[i]>22 and inl[i]<25]
print('hard-cut candidates (frame,time):',[(c,round(c/fps,2)) for c in cuts])
# freezes: diff ~0
fz=[];i=0
while i<len(a):
    if d[i]<0.15:
        j=i
        while j+1<len(a) and d[j+1]<0.15:j+=1
        fz.append((int(f[i]),j-i+1));i=j+1
    else:i+=1
print('frozen runs (start frame, length) len>=2:',[(x,round(x/fps,2),l) for x,l in fz if l>=2])
# brightness flashes
bs=np.convolve(br,np.ones(15)/15,'same')
fl=[(int(f[i]),round(f[i]/fps,2),round(br[i]-bs[i],1)) for i in range(len(a)) if br[i]-bs[i]>12]
print('flash frames (frame,time,+brightness):',fl[:30])
# per-second camera summary
print('sec: mean|pan| px/f, max|pan|, zoom%/s, shake(hf pan rms)')
for sec in range(0,int(len(a)/fps)+1):
    m=(f/fps>=sec)&(f/fps<sec+1)&(inl>=25)
    if m.sum()<5:print(f'{sec:2d}  (cut/low features)');continue
    pan=np.hypot(tx[m],ty[m]);zs=(np.prod(s[m])-1)*100
    hf=np.std(np.diff(tx[m]))+np.std(np.diff(ty[m]))
    print(f'{sec:2d}  {pan.mean():5.1f}  {pan.max():5.1f}  {zs:6.1f}  {hf:5.1f}')
