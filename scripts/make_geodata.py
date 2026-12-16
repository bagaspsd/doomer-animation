#!/usr/bin/env python3
"""Regenerates src/films/coup/geodata.ts (and public/coup/relief.jpg) from Natural Earth (public domain).

  python3 scripts/make_geodata.py [--data DIR]       DIR holds the Natural Earth geojson (downloaded if missing)
Needs shapely + numpy + Pillow (e.g. ~/.claude/skills/reverse-video/.venv/bin/python).

Pipeline: countries -> shift the antimeridian -> densify -> Lambert conic (scripts/geoproj.py, same maths as src/films/coup/mapart.ts)
-> clip to the canvas -> TOPOLOGICAL simplify (noded linework simplified once, faces re-polygonized, so neighbours share
identical borders with no gaps) -> classify every border segment -> back to lon/lat, centidegrees, delta coded.
"""
import json, math, os, sys, re, urllib.request
import numpy as np
from shapely.geometry import shape, box, Polygon, MultiPolygon, LineString, MultiLineString, Point
from shapely.ops import unary_union, polygonize, transform as sh_transform
from shapely import STRtree
import shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geoproj as G

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = '/tmp/ne'
if '--data' in sys.argv:
    DATA = sys.argv[sys.argv.index('--data') + 1]
os.makedirs(DATA, exist_ok=True)
BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
def load(name):
    p = os.path.join(DATA, name + '.geojson')
    if not os.path.exists(p):
        urllib.request.urlretrieve(BASE + name + '.geojson', p)
    return json.load(open(p))

PX = (G.X1 - G.X0) / 4096.0           # one px of a 4096-wide canvas, in raw units
def tol(px): return px * PX
SOVIET = {'Russia': 'ru', 'Ukraine': 'ua', 'Belarus': 'by', 'Moldova': 'md', 'Estonia': 'ee', 'Latvia': 'lv', 'Lithuania': 'lt',
          'Georgia': 'ge', 'Armenia': 'am', 'Azerbaijan': 'az', 'Kazakhstan': 'kz', 'Uzbekistan': 'uz', 'Turkmenistan': 'tm',
          'Kyrgyzstan': 'kg', 'Tajikistan': 'tj'}
SOV_ORDER = list(SOVIET.values())
CLIP = box(-0.03 * 2.16 + G.X0, G.Y0 - 0.03 * 0.94, G.X1 + 0.03 * 2.16, G.Y1 + 0.03 * 0.94)

def vproj(coords):
    a = np.asarray(coords, dtype=float)
    lon, lat = a[:, 0], a[:, 1]
    n, F = G._n, G._F
    t = n * np.radians(lon - G.LON0)
    rho = F / np.tan(np.pi / 4 + np.radians(lat) / 2) ** n
    return np.stack([rho * np.sin(t), G._rho0 - rho * np.cos(t)], axis=1)

def vunproj(a):
    a = np.asarray(a, dtype=float)
    d = G._rho0 - a[:, 1]
    rho = np.hypot(a[:, 0], d)
    th = np.arctan2(a[:, 0], d)
    lat = 2 * np.arctan((G._F / rho) ** (1 / G._n)) - np.pi / 2
    return np.stack([G.LON0 + np.degrees(th) / G._n, np.degrees(lat)], axis=1)

def shift_part(geom):
    """move western-hemisphere parts (Alaska, Chukotka's far tip) across the antimeridian: lon + 360"""
    out = []
    for g in (geom.geoms if hasattr(geom, 'geoms') else [geom]):
        if g.bounds[2] < -100:
            g = shapely.transform(g, lambda c: c + np.array([360.0, 0.0]))
        out.append(g)
    return out

LLBOX = box(-35, 5, 215, 88)
def to_canvas_space(geom):
    """lon/lat geometry (maybe multi) -> projected, clipped polygons (list)"""
    res = []
    for g in shift_part(geom):
        if g.geom_type == 'Polygon':
            g = shapely.segmentize(g, 0.4)
            g = g.intersection(LLBOX)
            if g.is_empty: continue
            parts = list(g.geoms) if hasattr(g, 'geoms') else [g]
            for q in parts:
                if q.geom_type != 'Polygon': continue
                q = shapely.transform(q, lambda c: vproj(c))
                q = q.buffer(0).intersection(CLIP)
                if q.is_empty: continue
                res += [x for x in (q.geoms if hasattr(q, 'geoms') else [q]) if x.geom_type == 'Polygon']
    return res

# ------------------------------------------------------------------ countries
cf = load('ne_50m_admin_0_countries')
countries = {}  # name -> list of polygons in canvas space
for f in cf['features']:
    nm = f['properties']['NAME']
    polys = to_canvas_space(shape(f['geometry']))
    for q in polys:
        # 1991 borders: Crimea (Natural Earth gives it to Russia) was part of the Ukrainian SSR
        lo, la = vunproj(np.array([[q.centroid.x, q.centroid.y]]))[0]
        own = 'Ukraine' if (nm == 'Russia' and 32.0 < lo < 37.0 and 44.0 < la < 46.5) else nm
        countries.setdefault(own, []).append(q)
# merge parts (Russia's two halves meet at 180E) without leaving the seam line
for nm in list(countries):
    u = unary_union(countries[nm])
    countries[nm] = [u]
names = sorted(countries)
print(len(names), 'countries in view')

# topological simplify
TOL_BORDER = float(os.environ.get('TOL', 0.55))
lines = unary_union([countries[n][0].boundary for n in names])
from shapely.ops import linemerge
lines = linemerge(lines)
segs = list(lines.geoms) if hasattr(lines, 'geoms') else [lines]
simp = []
for s in segs:
    if s.geom_type != 'LineString': continue
    t = tol(TOL_BORDER)
    q = s.simplify(t, preserve_topology=False)
    if q.length > 0 and len(q.coords) >= 2:
        simp.append(q)
faces = list(polygonize(unary_union(simp)))
print(len(segs), 'segments,', len(faces), 'faces')
orig = {n: countries[n][0] for n in names}
ftree = STRtree(faces)
face_owner = {}
for i, fc in enumerate(faces):
    rp = fc.representative_point()
    best = None
    for n in names:
        if orig[n].contains(rp):
            best = n; break
    if best: face_owner[i] = best
by_country = {}
for i, n in face_owner.items():
    by_country.setdefault(n, []).append(faces[i])
land = {n: unary_union(v) for n, v in by_country.items()}

def owner_at(pt):
    for i in ftree.query(pt):
        if i in face_owner and faces[i].contains(pt):
            return face_owner[i]
    return None

# classify the simplified segments
E = 0.5 * PX
cls_lines = {0: [], 1: [], 2: [], 3: [], 4: []}  # 0 foreign coast, 1 ussr outer land border, 2 republic border, 3 foreign border, 4 soviet coast
xmin, ymin, xmax, ymax = CLIP.bounds
for q in simp:
    c = list(q.coords)
    mid = q.interpolate(0.5, normalized=True)
    # find a segment near the middle for the normal
    p = np.array(mid.coords[0])
    best = None
    for a, b in zip(c[:-1], c[1:]):
        a = np.array(a); b = np.array(b)
        d = b - a
        L = np.hypot(*d)
        if L == 0: continue
        t = np.clip(np.dot(p - a, d) / L**2, 0, 1)
        dist = np.hypot(*(a + t * d - p))
        if best is None or dist < best[0]: best = (dist, d / L)
    nrm = np.array([-best[1][1], best[1][0]])
    A = owner_at(Point(*(p + nrm * E)))
    B = owner_at(Point(*(p - nrm * E)))
    # lines on the clip frame are not drawn
    bx0, by0, bx1, by1 = q.bounds
    if (bx0 == bx1 and (bx0 <= xmin + 1e-9 or bx0 >= xmax - 1e-9)) or (by0 == by1 and (by0 <= ymin + 1e-9 or by0 >= ymax - 1e-9)):
        continue
    sa = A in SOVIET; sb = B in SOVIET
    if A is None or B is None:
        k = 4 if (sa or sb) else 0
    elif A == B:
        continue
    elif sa and sb:
        k = 2
    elif sa or sb:
        k = 1
    else:
        k = 3
    cls_lines[k].append(q)
print({k: len(v) for k, v in cls_lines.items()})

# ------------------------------------------------------------------ encoding
def enc_coords(a):
    """projected coords -> lon/lat centidegrees, delta coded flat int list"""
    ll = vunproj(np.asarray(a))
    ints = np.round(ll * 100).astype(int)
    out = [int(ints[0][0]), int(ints[0][1])]
    prev = ints[0]
    for p in ints[1:]:
        d = p - prev
        if d[0] == 0 and d[1] == 0: continue
        out += [int(d[0]), int(d[1])]
        prev = p
    return out

def rings_of(g):
    res = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.geom_type != 'Polygon' or p.area < tol(1.2) ** 2 * 3: continue
        res.append(enc_coords(p.exterior.coords))
        for h in p.interiors:
            if Polygon(h).area > tol(1.2) ** 2 * 3: res.append(enc_coords(h.coords))
    return res

def lines_of(g):
    res = []
    for l in (g.geoms if hasattr(g, 'geoms') else [g]):
        if l.geom_type == 'LineString' and len(l.coords) >= 2: res.append(enc_coords(l.coords))
    return res

def jdump(o):
    return json.dumps(o, separators=(',', ':'))

ID = {'United States of America': 'us', 'United Kingdom': 'gb'}
def cid(n): return SOVIET.get(n) or ID.get(n) or re.sub(r'[^a-z]', '', n.lower())[:8]

country_out = []
for n in sorted(land, key=lambda n: (n not in SOVIET, SOV_ORDER.index(SOVIET[n]) if n in SOVIET else 0, n)):
    r = rings_of(land[n])
    if r:
        country_out.append({'id': cid(n), 'name': n, 'sov': n in SOVIET, 'rings': r})

# ------------------------------------------------------------------ lakes, rivers
lk = load('ne_50m_lakes')
LAKES_KEEP = {'Lake Baikal', 'Lake Ladoga', 'Lake Onega', 'Lake Balkhash', 'Issyk-Kul', 'North Aral Sea', 'South Aral Sea', 'Lake Peipus', 'Lake Pskov',
              'Lake Khanka', 'Lake Taymyr', 'Rybinsk Reservoir', 'Bratsk Reservoir', 'Kakhovka Reservoir', 'Kremenchuk Reservoir', 'Lake Il\'Men\'',
              'Samara Reservoir', 'Lake Sevan', 'Lake Zaysan', 'Tengiz Köli', 'Lake Beloye', 'Ozero Kubenskoye', 'Lake Van', 'Lake Urmia', 'Vilyuy Reservoir',
              'Lake Saimaa', 'Vänern', 'Vättern', 'Lake Vygozero', 'Lake Topozero', 'Lake Segozerskoye', 'Lake Srednye Kuyto', 'Ozero Khantayskoye',
              'Siletitengiz Köli', 'Toktogul Res.', 'Lake Kovdozero', 'Lake Umbozero', 'Umbozero Lake', 'Syvash', 'Lake Tuz', 'Ozero Kulundinskoye', 'L. Chany',
              'Shardara Bögeni', 'Sarygamysh Köli', 'Barsakelmes Lake', 'Kaliningradskiy Zaliv', 'Zalev Wislany', 'Inarijärvi', 'Päijänne', 'Oulujärvi', 'Ubinskoye Lake',
              'Hulun Nuur', 'Buyr Nuur', 'Khövsgöl Nuur', 'Uvs Nuur', 'Har Us Nuur', 'Lake Kovdozero', 'Alaköl', 'Bosten Hu', 'Qusmuryn Köli', 'Lake Beloye', 'Ozero Chukochye'}
lake_out = []
for f in lk['features']:
    nm = f['properties']['name']
    if nm not in LAKES_KEEP: continue
    ps = to_canvas_space(shape(f['geometry']))
    if not ps: continue
    g = unary_union(ps).simplify(tol(0.45))
    r = rings_of(g)
    if r: lake_out.append({'name': nm, 'rings': r})
print(len(lake_out), 'lakes')

rv = load('ne_50m_rivers_lake_centerlines')
RIVERS = {'Volga': 'Volga', 'Dnipro': 'Dnieper', 'Dnepre': 'Dnieper', 'Don': 'Don', 'Ob': 'Ob', 'Ertis': 'Irtysh', 'Irtysh': 'Irtysh', 'Lena': 'Lena', 'Yenisey': 'Yenisei',
          'Verkhniy Yenisey': 'Yenisei', 'Malyy Yenisey': 'Yenisei', 'Angara': 'Angara', 'Amur': 'Amur', 'Heilong Jiang': 'Amur', 'Amu  Darya': 'Amu Darya', 'Syr Darya': 'Syr Darya',
          'Kama': 'Kama', 'Ural': 'Ural', 'Pechora': 'Pechora', 'Severnaya Dvina': 'Severnaya Dvina', 'Daugava': 'Daugava', 'Neva': 'Neva', 'Dniester': 'Dniester',
          'Danube': 'Danube', 'Donau': 'Danube', 'Kolyma': 'Kolyma', 'Indigirka': 'Indigirka', 'Aldan': 'Aldan', 'Vilyuy': 'Vilyuy', 'Olenëk': 'Olenyok', 'Khatanga': 'Khatanga',
          'Lower Tunguska': 'Lower Tunguska', 'Tobol': 'Tobol', 'Selenge (Selenga)': 'Selenga', 'Vistula': 'Vistula', 'Naryn': 'Naryn', 'Sukhona': 'Sukhona', 'Vychegda': 'Vychegda',
          'Svir’': 'Svir', 'Tom’': 'Tom', 'Anadyr’': 'Anadyr', 'Argun’': 'Amur', 'Songhua': 'Songhua', 'Tisza': 'Tisza', 'Tisa': 'Tisza', 'Taz': 'Taz', 'Kheta': 'Khatanga',
          'Euphrates': 'Euphrates', 'Firat': 'Euphrates', 'Tigris': 'Tigris', 'Dicle': 'Tigris', 'Panj': 'Amu Darya', 'Rhine': 'Rhine', 'Oder': 'Oder', 'Elbe': 'Elbe', 'Helmand': 'Helmand',
          'Huang': 'Huang He', 'Kamchatka': 'Kamchatka'}
riv_by = {}
for f in rv['features']:
    nm = f['properties']['name']
    if nm not in RIVERS: continue
    g = shape(f['geometry'])
    parts = []
    for gg in (g.geoms if hasattr(g, 'geoms') else [g]):
        for sg in shift_part(gg):
            parts.append(sg)
    for sg in parts:
        sg = shapely.segmentize(sg, 0.4)
        sg = sg.intersection(LLBOX)
        if sg.is_empty: continue
        sg = shapely.transform(sg, lambda c: vproj(c)) if sg.geom_type == 'LineString' else unary_union([shapely.transform(x, lambda c: vproj(c)) for x in sg.geoms if x.geom_type == 'LineString'])
        sg = sg.intersection(CLIP)
        if sg.is_empty: continue
        riv_by.setdefault(RIVERS[nm], []).append(sg)
river_out = []
for nm, gs in riv_by.items():
    m = unary_union(gs)
    from shapely.ops import linemerge
    try: m = linemerge(m)
    except Exception: pass
    m = m.simplify(tol(0.6))
    ls = lines_of(m)
    if ls: river_out.append({'name': nm, 'lines': ls})
print(len(river_out), 'rivers')

# ------------------------------------------------------------------ places
CITIES = [  # name, lon, lat, rank (1 capital of a republic / big), label anchor (0 right,1 left,2 above,3 below)
    ('Moscow', 37.62, 55.75, 0, 0), ('Leningrad', 30.32, 59.94, 1, 1), ('Kyiv', 30.52, 50.45, 1, 1), ('Minsk', 27.57, 53.9, 1, 1),
    ('Riga', 24.1, 56.95, 1, 1), ('Tallinn', 24.75, 59.44, 1, 2), ('Vilnius', 25.28, 54.69, 1, 1), ('Kishinev', 28.86, 47.01, 1, 1),
    ('Tbilisi', 44.8, 41.72, 1, 1), ('Yerevan', 44.51, 40.18, 1, 1), ('Baku', 49.87, 40.41, 1, 0), ('Tashkent', 69.24, 41.3, 1, 1),
    ('Alma-Ata', 76.89, 43.24, 1, 3), ('Ashkhabad', 58.38, 37.95, 1, 3), ('Frunze', 74.59, 42.87, 1, 2), ('Dushanbe', 68.78, 38.56, 1, 1),
    ('Novosibirsk', 82.92, 55.03, 1, 0), ('Vladivostok', 131.89, 43.12, 1, 1), ('Sverdlovsk', 60.6, 56.84, 2, 0), ('Kuibyshev', 50.1, 53.2, 2, 0),
    ('Odessa', 30.72, 46.48, 2, 1), ('Murmansk', 33.08, 68.97, 2, 0), ('Irkutsk', 104.3, 52.29, 2, 0), ('Yakutsk', 129.73, 62.03, 2, 0),
    ('Magadan', 150.8, 59.56, 2, 0), ('Khabarovsk', 135.08, 48.48, 2, 0), ('Volgograd', 44.5, 48.7, 2, 0), ('Arkhangelsk', 40.54, 64.54, 2, 0),
    ('Norilsk', 88.2, 69.35, 2, 0), ('Petropavlovsk', 158.65, 53.04, 2, 1), ('Krasnoyarsk', 92.87, 56.01, 2, 0), ('Omsk', 73.37, 54.99, 2, 0),
]
city_out = [{'name': n, 'lon': lo, 'lat': la, 'rank': r, 'dir': d} for n, lo, la, r, d in CITIES]

# ------------------------------------------------------------------ write
out = {
    'countries': country_out,
    'borders': {k: [e for q in cls_lines[k] for e in lines_of(q)] for k in cls_lines},
    'lakes': lake_out, 'rivers': river_out, 'cities': city_out,
}
dst = os.path.join(ROOT, 'src/films/coup/geodata.ts')
with open(dst, 'w') as f:
    f.write('// GENERATED by scripts/make_geodata.py from Natural Earth 1:50m (public domain). Do not edit by hand.\n')
    f.write('// Rings/lines are flat int arrays in centidegrees (lon, lat), delta coded after the first point; decode with decodeLine().\n')
    f.write('export interface GeoCountry { id: string; name: string; sov: boolean; rings: number[][] }\n')
    f.write('export interface GeoLake { name: string; rings: number[][] }\n')
    f.write('export interface GeoRiver { name: string; lines: number[][] }\n')
    f.write('export interface GeoCity { name: string; lon: number; lat: number; rank: number; dir: number }\n')
    f.write('/** border classes: 0 foreign coast, 1 USSR outer land border, 2 republic border, 3 foreign border, 4 Soviet coast */\n')
    f.write('export type GeoBorders = Record<0 | 1 | 2 | 3 | 4, number[][]>;\n')
    f.write('export function decodeLine(a: number[]): [number, number][] {\n  const o: [number, number][] = [];\n  let x = a[0], y = a[1];\n  o.push([x / 100, y / 100]);\n  for (let i = 2; i < a.length; i += 2) {\n    x += a[i];\n    y += a[i + 1];\n    o.push([x / 100, y / 100]);\n  }\n  return o;\n}\n')
    f.write('export const SOVIET_IDS = ' + jdump(SOV_ORDER) + ';\n')
    f.write('export const COUNTRIES: GeoCountry[] = ' + jdump(out['countries']) + ';\n')
    f.write('export const BORDERS: GeoBorders = ' + jdump(out['borders']) + ' as unknown as GeoBorders;\n')
    f.write('export const LAKES: GeoLake[] = ' + jdump(out['lakes']) + ';\n')
    f.write('export const RIVERS: GeoRiver[] = ' + jdump(out['rivers']) + ';\n')
    f.write('export const CITIES: GeoCity[] = ' + jdump(out['cities']) + ';\n')
print('wrote', dst, os.path.getsize(dst) // 1024, 'KB')

# ------------------------------------------------------------------ relief: Natural Earth shaded relief (public domain) reprojected to the map's conic
def make_relief(w=3072):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    src = os.path.join(DATA, 'GRAY_50M_SR_W.tif')
    if not os.path.exists(src):
        urllib.request.urlretrieve('https://raw.githubusercontent.com/nvkelso/natural-earth-raster/master/50m_rasters/GRAY_50M_SR_W/GRAY_50M_SR_W.tif', src)
    im = np.asarray(Image.open(src).convert('L'), dtype=np.float32)
    sh, sw = im.shape
    h = int(round(w / G.ASPECT))
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    x = G.X0 + u * (G.X1 - G.X0)
    y = G.Y1 - v * (G.Y1 - G.Y0)
    X, Y = np.meshgrid(x, y)
    d = G._rho0 - Y
    rho = np.hypot(X, d)
    th = np.arctan2(X, d)
    lat = np.degrees(2 * np.arctan((G._F / rho) ** (1 / G._n)) - np.pi / 2)
    lon = G.LON0 + np.degrees(th) / G._n
    lon = (lon + 180) % 360 - 180
    fx = (lon + 180) / 360 * sw - 0.5
    fy = (90 - lat) / 180 * sh - 0.5
    fy = np.clip(fy, 0, sh - 1.001)
    x0 = np.floor(fx).astype(int); y0 = np.floor(fy).astype(int)
    ax = fx - x0; ay = fy - y0
    x0 %= sw; x1 = (x0 + 1) % sw; y1 = y0 + 1
    val = (im[y0, x0] * (1 - ax) * (1 - ay) + im[y0, x1] * ax * (1 - ay) + im[y1, x0] * (1 - ax) * ay + im[y1, x1] * ax * ay)
    out = os.path.join(ROOT, 'public/coup/relief.jpg')
    Image.fromarray(np.clip(val, 0, 255).astype(np.uint8)).save(out, quality=82, optimize=True)
    print('wrote', out, os.path.getsize(out) // 1024, 'KB', (w, h))

if '--no-relief' not in sys.argv:
    make_relief()
