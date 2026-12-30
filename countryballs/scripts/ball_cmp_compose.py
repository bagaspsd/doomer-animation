import sys
from PIL import Image
ref, ours, out, x, y, w, h, S = sys.argv[1:9]; x, y, w, h, S = int(x), int(y), int(w), int(h), int(S)
r = Image.open(ref).convert('RGB').crop((x, y, x + w, y + h)).resize((w * S, h * S), Image.LANCZOS)
o = Image.open(ours).convert('RGB')
c = Image.new('RGB', (w * S * 2 + 8, h * S), (255, 0, 255)); c.paste(r, (0, 0)); c.paste(o, (w * S + 8, 0)); c.save(out)
