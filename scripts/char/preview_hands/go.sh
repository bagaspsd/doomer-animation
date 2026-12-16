export PW=/opt/node-tools/node_modules/playwright
# usage: go.sh OUTDIR VIEW SLEEVE|none ROT NAME
python3 scripts/char/preview_hands/grid.py "$@" && python3 -c "
from PIL import Image
im=Image.open('$1/$5.png'); h=im.size[1]
im.crop((0,0,1200,h//2)).save('$1/a.png'); im.crop((0,h//2,1200,h)).save('$1/b.png')"
