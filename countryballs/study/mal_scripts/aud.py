import numpy as np,librosa,json
y,sr=librosa.load('assets/references/mal.wav',sr=22050,mono=True);hop=256
S=np.abs(librosa.stft(y,n_fft=2048,hop_length=hop));f=librosa.fft_frequencies(sr=sr,n_fft=2048)
t=librosa.frames_to_time(np.arange(S.shape[1]),sr=sr,hop_length=hop)
def peaks(band,delta=0.9,wait=14):
    x=S[(f>=band[0])&(f<band[1])].sum(0);fl=np.maximum(0,np.diff(x,prepend=x[0]))
    pk=librosa.util.peak_pick(fl,pre_max=8,post_max=8,pre_avg=24,post_avg=24,delta=fl.std()*delta,wait=wait)
    return t[pk],fl[pk]/fl.max()
bass,bs=peaks((20,150));mid,ms=peaks((1500,5000));full=librosa.onset.onset_detect(y=y,sr=sr,hop_length=hop,units='time',backtrack=False)
np.save('/tmp/claude-0/s/366678236081/scratchpad/mal/on_bass.npy',bass);np.save('/tmp/claude-0/s/366678236081/scratchpad/mal/on_mid.npy',mid);np.save('/tmp/claude-0/s/366678236081/scratchpad/mal/on_full.npy',full)
print(len(bass),len(mid),len(full))
tempo,beats=librosa.beat.beat_track(y=y,sr=sr,hop_length=hop,units='time')
print('tempo',tempo,'first beats',beats[:12].round(3))
np.save('/tmp/claude-0/s/366678236081/scratchpad/mal/beats.npy',beats)
