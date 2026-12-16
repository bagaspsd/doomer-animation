import sys,glob
from PIL import Image
out=sys.argv[1]; files=sys.argv[2:]
W=400; cells=[]
for f in files:
  im=Image.open(f).convert('RGBA'); bg=Image.new('RGBA',im.size,(214,226,238,255)); bg.alpha_composite(im); cells.append(bg.crop((120,0,904,1024)).resize((W,int(W*1024/784))))
cols=4; rows=(len(cells)+cols-1)//cols
sheet=Image.new('RGB',(W*cols,cells[0].height*rows),'white')
for i,c in enumerate(cells): sheet.paste(c.convert('RGB'),((i%cols)*W,(i//cols)*c.height))
sheet.save(out)
