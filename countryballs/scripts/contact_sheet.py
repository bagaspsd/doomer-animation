#!/usr/bin/env python3
"""contact_sheet.py [dir] : builds out/key/contact_sheet_*.png (labelled thumbnails) from numbered PNGs (+ 2x2 hit-stop sheet if present)."""
import sys, glob, os
from PIL import Image, ImageDraw, ImageFont
d = sys.argv[1] if len(sys.argv) > 1 else 'out/key'
files = sorted((f for f in glob.glob(d + '/[0-9]*_*.png')), key=lambda f: int(os.path.basename(f).split('_')[0]))
cols, tw, th = 6, 360, 640
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
except: font = None
per = cols * 3
for si in range(0, len(files), per):
    chunk = files[si:si + per]; rows = (len(chunk) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * (th + 30)), (30, 30, 30)); dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(chunk):
        im = Image.open(f).convert('RGB').resize((tw, th), Image.LANCZOS); x, y = (i % cols) * tw, (i // cols) * (th + 30)
        sheet.paste(im, (x, y + 30)); dr.text((x + 6, y + 4), os.path.basename(f)[:-4][:32], fill=(255, 255, 255), font=font)
    out = f'{d}/contact_sheet_{si // per + 1}.png'; sheet.save(out); print(out)
