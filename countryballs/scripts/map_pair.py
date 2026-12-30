# side-by-side: reference frame (576 upscaled x1.875, left) vs our map render (right). usage: map_pair.py name ref.png z anchorLon anchorLat anchorSx anchorSy [optsJSON] [cropx0,y0,x1,y1 in 1080 space]
import math,subprocess,sys,cv2,numpy as np,json
name,ref,z,alon,alat,sx,sy=sys.argv[1:8]; z=float(z); alon=float(alon); alat=float(alat); sx=float(sx); sy=float(sy)
opts=sys.argv[8] if len(sys.argv)>8 else '{}'; crop=[int(v) for v in sys.argv[9].split(',')] if len(sys.argv)>9 else None
M=lambda la: math.log(math.tan(math.pi/4+math.radians(la)/2))/math.radians(1)
tx=(alon-92)*70; ty=-(M(alat)-M(14))*70
cx=tx-(sx-540)/z; cy=ty-(sy-540)/z
lon=cx/70+92; m=M(14)-cy/70; lat=math.degrees(2*math.atan(math.exp(math.radians(m)))-math.pi/2)
out='out/map2/pairs/%s_ours.png'%name
subprocess.run(['node','scripts/map_render1.mjs',out,str(lon),str(lat),str(z),'1080','1080',opts],check=True)
r=cv2.imread(ref); r=cv2.resize(r,(1080,1080),interpolation=cv2.INTER_CUBIC); o=cv2.imread(out)
if crop: x0,y0,x1,y1=crop; r=r[y0:y1,x0:x1]; o=o[y0:y1,x0:x1]
cv2.imwrite('out/map2/pairs/%s.png'%name,np.hstack([r,np.full((r.shape[0],8,3),255,np.uint8),o]))
