import json,sys,numpy as np,librosa
nm=sys.argv[1]
y,sr=librosa.load(f'assets/references/{nm}.wav',sr=22050,mono=True);hop=256
oenv=librosa.onset.onset_strength(y=y,sr=sr,hop_length=hop)
S=np.abs(librosa.stft(y,n_fft=2048,hop_length=hop));f=librosa.fft_frequencies(sr=sr,n_fft=2048)
low=S[f<150].sum(0);t=librosa.frames_to_time(np.arange(len(low)),sr=sr,hop_length=hop)
fl=np.maximum(0,np.diff(low,prepend=low[0]))
pk=librosa.util.peak_pick(fl,pre_max=8,post_max=8,pre_avg=24,post_avg=24,delta=fl.std()*0.9,wait=14)
kicks=t[pk]
tempo=librosa.feature.tempo(onset_envelope=oenv,sr=sr,hop_length=hop)[0]
rms=librosa.feature.rms(y=y,hop_length=hop)[0]
print(nm,'tempo(librosa)',round(float(tempo),1),'dur',round(len(y)/sr,2),'n bass onsets',len(kicks))
print('bass onsets:',np.round(kicks,2).tolist()[:80])
# loudness per second
print('rms/s:',[round(float(rms[(t>=s)&(t<s+1)].mean()),3) for s in range(int(len(y)/sr))])
# visual events
rows=np.array(json.load(open(f'study/cam_{nm}.json')),float);fps=30
f_=rows[:,0];tx=rows[:,2];ty=rows[:,3];s_=rows[:,1];inl=rows[:,4];d=rows[:,5]
sp=np.hypot(tx,ty);zr=np.abs(s_-1)*100
ev=[int(f_[i]) for i in range(2,len(sp)-2) if sp[i]>18 and sp[i]>=sp[i-1] and sp[i]>=sp[i+1] and sp[i]>=sp[i-2] and sp[i]>=sp[i+2]]
print('camera impact punches (frames):',len(ev))
dt=[]
for e in ev:
    te=e/fps; j=np.argmin(np.abs(kicks-te)); dt.append(te-kicks[j])
dt=np.array(dt);print('visual-punch minus nearest bass onset (s): median %.3f  mean|.| %.3f  within +-50ms %d/%d  within +-100ms %d/%d'%(np.median(dt),np.abs(dt).mean(),(np.abs(dt)<0.05).sum(),len(dt),(np.abs(dt)<0.1).sum(),len(dt)))
print('punch times:',[round(e/fps,2) for e in ev][:60])
np.save(f'study/kicks_{nm}.npy',kicks)
