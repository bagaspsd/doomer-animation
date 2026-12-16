import sys,subprocess,numpy as np
vid,out=sys.argv[1],sys.argv[2]
W,H=54,96
p=subprocess.Popen(['ffmpeg','-loglevel','error','-i',vid,'-vf',f'scale={W}:{H}:flags=area','-pix_fmt','rgb24','-f','rawvideo','-'],stdout=subprocess.PIPE)
buf=p.stdout.read()
a=np.frombuffer(buf,np.uint8).reshape(-1,H,W,3)
np.save(out,a); print(a.shape)
