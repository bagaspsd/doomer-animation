# python3 scripts/run/montage.py <frames_dir> <out_prefix> [cols=3] [rows=10]  -> sheets of cols*rows frames in time order (left-to-right, top-to-bottom)
import sys, glob
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; cols = int(sys.argv[3]) if len(sys.argv) > 3 else 3; rows = int(sys.argv[4]) if len(sys.argv) > 4 else 10
fs = sorted(glob.glob(d + '/s*.png')); per = cols * rows
for si in range(0, len(fs), per):
    part = fs[si:si + per]; im0 = Image.open(part[0]); w, h = im0.size
    W = Image.new('RGB', (w * cols, h * rows), 'white'); dr = ImageDraw.Draw(W)
    for i, f in enumerate(part):
        W.paste(Image.open(f).convert('RGB'), ((i % cols) * w, (i // cols) * h)); dr.text(((i % cols) * w + 3, (i // cols) * h + 2), str(si + i), fill=(200, 0, 0))
    W.save(f'{out}_{si // per}.png')
print(len(fs), 'frames')
