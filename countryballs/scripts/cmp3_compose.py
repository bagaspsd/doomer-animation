import sys, json, re, os
from PIL import Image
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
for key,ref,crop in json.loads(sys.argv[1]):
    m=re.match(r'([a-z]+)(\d+)',ref); src=f'{root}/assets/references/{m.group(1)}/{int(m.group(2)):04d}.png'
    L=Image.open(src).convert('RGB').resize((1080,1080),Image.LANCZOS)
    R=Image.open(f'{root}/out/cmp3/full_{key}.png').convert('RGB').crop((0,crop,1080,crop+1080))
    im=Image.new('RGB',(2160,1080)); im.paste(L,(0,0)); im.paste(R,(1080,0)); im.save(f'{root}/out/cmp3/pair_{key}.png')
