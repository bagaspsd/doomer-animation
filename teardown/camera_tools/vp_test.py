import numpy as np, cv2, math, sys
sys.path.insert(0,'.')
from vp import *
H,W=960,540
def render(fov,yaw,pitch,cam_h=1.5):
    f=0.5*H/math.tan(math.radians(fov)/2)
    img=np.zeros((H,W),np.uint8)+200
    R=np.array([[math.cos(yaw),0,math.sin(yaw)],[0,1,0],[-math.sin(yaw),0,math.cos(yaw)]])
    cp,sp=math.cos(pitch),math.sin(pitch); Rp=np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])
    Rc=Rp@R
    def proj(p):
        q=Rc@(np.array(p)-np.array([0,cam_h,0]))
        if q[2]<0.1: return None
        return (W/2+f*q[0]/q[2], H/2-f*q[1]/q[2])
    segs=[]
    for x in range(-6,7):
        segs.append(((x,0,0.5),(x,0,30)))
    for z in range(1,30,1):
        segs.append(((-6,0,z),(6,0,z)))
    for x in range(-6,7,2): segs.append(((x,0,3),(x,3,3)))
    for a,b in segs:
        # clip z
        pa,pb=proj(a),proj(b)
        if pa and pb: cv2.line(img,(int(pa[0]),int(pa[1])),(int(pb[0]),int(pb[1])),20,2,cv2.LINE_AA)
    return img
for fov in (30,45,60,75,90):
  for yaw,pitch in ((0.5,0.1),(0.7,-0.15),(0.4,0.0)):
    im=render(fov,yaw,pitch)
    r=focal_from_frame(im)
    fs=[round(fov_from_fn(x[0]),1) for x in r['f']] if r else None
    print(fov,yaw,pitch,fs)
