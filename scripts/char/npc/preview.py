# Contact sheets of the layer library laid over the reference sheet. usage: preview.py <out.png> <view> <id> [<id>...]   (ids may be cat:beard etc.)
import json, sys, io, os, base64
import numpy as np
from PIL import Image, ImageDraw
import resvg_py
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
LAY = ROOT + '/public/char/layers/'
_S = Image.open('/home/user/ws/refs9/gray_npc_sheet.png').convert('RGB')
SHEET = Image.new('RGB', (_S.width+400, _S.height+400), (255,255,255)); SHEET.paste(_S, (200,200))
IDX = json.load(open(LAY + 'index.json'))
PAL = IDX['palette']; K = IDX['scale']
ORIGIN = {'front': (393.5, 26), '34': (677.0, 26), 'back': (950.0, 26)}
def svg_for(el, view, attach_filter=None, pal=PAL, w=0, h=0, ox=0, oy=0, zoom=1):
    # layers are in units relative to the frame origin; sheet px = units/K + origin
    v = el['views'].get(view)
    if not v: return None
    parts = []
    PL = {'armU': [(-61,148),(61,148)], 'armF': [(-63,204),(63,204)], 'leg': [(-21,236),(21,236)]}
    pal = {**pal, **(el.get('palette') or {})}
    ORDER = ['back','leg','skirt','torso','armU','armF','over','head']
    for att, layers in sorted(v.items(), key=lambda kv: ORDER.index(kv[0]) if kv[0] in ORDER else 9):
        if (attach_filter and att not in attach_filter) or (not attach_filter and att == 'back'): continue
        offs = PL.get(att, [(0,0)])
        for ox_, oy_ in offs:
          parts.append(f'<g transform="translate({ox_*K} {oy_*K})">')
          for L in layers:
            c = pal.get(L['color'], L['color'])
            if L['role'] == 'ink' and 'w' in L:
                parts.append(f'<path d="{L["d"]}" fill="none" stroke="#000" stroke-width="{L["w"]}" stroke-linecap="{L.get("cap","round")}" stroke-linejoin="round"/>')
            else:
                op = f' fill-opacity="{L["alpha"]}"' if L.get('alpha') else ''
                parts.append(f'<path d="{L["d"]}" fill="{c}" fill-rule="{L.get("rule","nonzero")}"{op}/>')
          parts.append('</g>')
    return ''.join(parts)
def render(ids, view, out, cols=4, pal=PAL, crop=None, zoom=3, attach=None):
    cx, cy = ORIGIN[view]
    x0, y0, x1, y1 = crop or (-100, -110, 100, 200)  # relative to the frame origin, sheet px
    W, H = int((x1 - x0) * zoom), int((y1 - y0) * zoom)
    tiles = []
    for i in ids:
        el = json.load(open(LAY + i + '.json'))
        bg = SHEET.crop((int(cx + x0)+200, int(cy + y0)+200, int(cx + x1)+200, int(cy + y1)+200)).resize((W, H), Image.LANCZOS) if False else None
        base = Image.new('RGB', (int(x1 - x0), int(y1 - y0)), (255, 255, 255))
        base.paste(SHEET.crop((int(cx + x0)+200, int(cy + y0)+200, int(cx + x1)+200, int(cy + y1)+200)), (0, 0))
        base = base.resize((W, H), Image.LANCZOS)
        body = svg_for(el, view, attach, pal)
        if body:
            svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="{x0*K} {y0*K} {(x1-x0)*K} {(y1-y0)*K}">{body}</svg>'
            png = resvg_py.svg_to_bytes(svg_string=svg)
            ov = Image.open(io.BytesIO(png)).convert('RGBA')
            base = base.convert('RGBA'); base.alpha_composite(ov); base = base.convert('RGB')
        d = ImageDraw.Draw(base); d.text((4, 2), i, fill=(200, 0, 0))
        tiles.append(base)
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * W, rows * H), (255, 255, 255))
    for n, t in enumerate(tiles): sheet.paste(t, ((n % cols) * W, (n // cols) * H))
    sheet.save(out); return sheet
if __name__ == '__main__':
    out, view, *ids = sys.argv[1:]
    sel = []
    for i in ids:
        if i.startswith('cat:'): sel += [k for k, v in IDX['elements'].items() if v['cat'] == i[4:]]
        else: sel.append(i)
    render(sel, view, out, cols=int(os.environ.get('COLS', 4)), zoom=float(os.environ.get('ZOOM', 2.2)), crop=tuple(map(float, os.environ['CROP'].split(','))) if 'CROP' in os.environ else None)
