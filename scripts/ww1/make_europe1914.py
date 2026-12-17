"""Builds src/films/ww1/europe1914.ts: Europe on 1 July 1914 from the repo's Natural Earth 1:50m data (coup geodata).
Modern countries are regrouped into the 1914 powers (hand-drawn split polygons for Galicia, Transylvania, Alsace, Posen ...), projected
(Lambert conformal conic) into metres on a table sheet, clipped to the sheet, and written as simplified polygons."""
import json, re, math, sys
from shapely.geometry import Polygon, MultiPolygon, box, Point
from shapely.ops import unary_union
from shapely import make_valid

SRC = '/home/user/doomer-animation/src/films/coup/geodata.ts'
OUT = '/home/user/doomer-animation/src/films/ww1/europe1914.ts'
s = open(SRC).read()
m = re.search(r'export const COUNTRIES: GeoCountry\[\] = (\[.*?\]);\nexport const BORDERS', s, re.S)
data = json.loads(m.group(1))
def dec(a):
    x, y = a[0], a[1]; o = [(x/100, y/100)]
    for i in range(2, len(a), 2):
        x += a[i]; y += a[i+1]; o.append((x/100, y/100))
    return o
C = {}
for c in data:
    polys = []
    for r in c['rings']:
        pts = dec(r)
        if len(pts) < 4: continue
        p = Polygon(pts)
        if not p.is_valid: p = make_valid(p)
        polys.append(p)
    C[c['id']] = unary_union(polys)

def P(*pts): return Polygon(pts)
EXT = box(-30, 20, 70, 80)
# ---- 1914 split regions (lon, lat)
GER_EAST = P((13.2, 56), (21.2, 56), (22.0, 55.4), (22.9, 54.8), (22.8, 54.35), (22.45, 53.7), (21.2, 53.55), (20.6, 53.3), (20.1, 53.2), (19.2, 52.9), (18.8, 52.5), (18.4, 52.05), (18.1, 51.65), (18.2, 51.3), (18.7, 51.0), (19.1, 50.5), (19.0, 50.3), (17.5, 50.0), (15.0, 50.7), (13.2, 51.0))
GER_NSCHL = P((8.0, 54.0), (11.0, 54.0), (11.0, 55.12), (8.0, 55.12))
GER_ALS = P((5.9, 49.55), (6.35, 49.5), (6.15, 48.95), (6.6, 48.55), (6.95, 48.35), (7.05, 47.6), (8.3, 47.5), (8.3, 49.6), (5.9, 49.6))
GER_EUPEN = P((5.95, 50.3), (6.45, 50.3), (6.45, 50.85), (5.95, 50.85))
AH_GAL = P((18.5, 48.5), (18.5, 50.1), (19.4, 50.25), (19.9, 50.4), (20.7, 50.5), (21.8, 50.7), (22.8, 50.5), (23.6, 50.4), (24.1, 50.55), (25.2, 50.35), (26.1, 50.0), (26.4, 49.6), (26.6, 48.5), (26.2, 48.2), (25.2, 47.9), (21, 47.6), (18.5, 47.6))
AH_TRANS = P((19, 43), (22.8, 43), (22.8, 44.5), (23.6, 45.4), (25.3, 45.55), (26.5, 45.8), (26.9, 46.4), (26.7, 47.3), (26.5, 48.5), (19, 48.5))
AH_VOJ = P((18.5, 45.3), (18.5, 44.97), (20.4, 44.97), (20.45, 44.85), (21.3, 44.9), (21.7, 44.75), (22.2, 44.6), (22.8, 44.5), (23.0, 45.6), (22.8, 46.0))
AH_ITALY = P((10.3, 46.6), (10.4, 45.85), (11.3, 45.7), (12.1, 46.05), (12.7, 46.4), (13.1, 46.4), (13.6, 46.1), (13.6, 45.6), (14.2, 45.6), (14.2, 47), (10.3, 47))

def clip(g, region): return g.intersection(region)
def minus(g, *rs):
    for r in rs: g = g.difference(r)
    return g
U = unary_union
land_extra = {}
# Poland: German east, Austrian Galicia, rest Russian
pl = C['poland']
PL_DE = clip(pl, GER_EAST); PL_AH = clip(pl, AH_GAL); PL_RU = minus(pl, GER_EAST, AH_GAL)
UA_AH = clip(C['ua'], AH_GAL); UA_RU = minus(C['ua'], AH_GAL)
RO_AH = clip(C['romania'], AH_TRANS); RO = minus(C['romania'], AH_TRANS)
SR_AH = clip(C['serbia'], AH_VOJ); SR = minus(C['serbia'], AH_VOJ)
IT_AH = clip(C['italy'], AH_ITALY); IT = minus(C['italy'], AH_ITALY)
FR_DE = clip(C['france'], GER_ALS); FR = minus(C['france'], GER_ALS)
DK_DE = clip(C['denmark'], GER_NSCHL); DK = minus(C['denmark'], GER_NSCHL)
BE_DE = clip(C['belgium'], GER_EUPEN); BE = minus(C['belgium'], GER_EUPEN)
RU_KAL = clip(C['ru'], P((19, 54), (23.5, 54), (23.5, 55.3), (19, 55.3)))   # East Prussia (Koenigsberg)
LT_DE = clip(C['lt'], P((20.5, 55.2), (21.9, 55.2), (21.9, 55.95), (20.5, 55.95)))   # Memel
RU_REST = minus(C['ru'], P((19, 54), (23.5, 54), (23.5, 55.3), (19, 55.3)))
LT_RU = minus(C['lt'], P((20.5, 55.2), (21.9, 55.2), (21.9, 55.95), (20.5, 55.95)))

# unit = (power, key, geometry)  power: ru de ah fr gb it ot sr, else minor with the state id
UNITS = [
 ('ru', 'ru', RU_REST), ('ru', 'ua', UA_RU), ('ru', 'by', C['by']), ('ru', 'md', C['md']), ('ru', 'ee', C['ee']), ('ru', 'lv', C['lv']), ('ru', 'lt', LT_RU), ('ru', 'fi', C['finland']),
 ('ru', 'ge', C['ge']), ('ru', 'am', C['am']), ('ru', 'az', C['az']), ('ru', 'pl', PL_RU),
 ('de', 'de', C['germany']), ('de', 'pl', PL_DE), ('de', 'kg', RU_KAL), ('de', 'lt', LT_DE), ('de', 'fr', FR_DE), ('de', 'dk', DK_DE), ('de', 'be', BE_DE),
 ('ah', 'at', C['austria']), ('ah', 'hu', C['hungary']), ('ah', 'cz', C['czechia']), ('ah', 'sk', C['slovakia']), ('ah', 'si', C['slovenia']), ('ah', 'hr', C['croatia']), ('ah', 'ba', C['bosniaan']),
 ('ah', 'pl', PL_AH), ('ah', 'ua', UA_AH), ('ah', 'ro', RO_AH), ('ah', 'sr', SR_AH), ('ah', 'it', IT_AH),
 ('fr', 'fr', FR), ('fr', 'dz', C['algeria']), ('fr', 'tn', C['tunisia']),
 ('gb', 'gb', C['gb']), ('gb', 'ie', C['ireland']), ('gb', 'im', C['isleofma']), ('gb', 'je', C['jersey']), ('gb', 'cy', U([C['cyprus'], C['ncyprus']])), ('gb', 'eg', C['egypt']), ('gb', 'mt', C['malta']),
 ('it', 'it', IT), ('it', 'ly', C['libya']),
 ('ot', 'tr', C['turkey']), ('ot', 'sy', C['syria']), ('ot', 'lb', C['lebanon']), ('ot', 'il', U([C['israel'], C['palestin']])), ('ot', 'jo', C['jordan']), ('ot', 'iq', C['iraq']), ('ot', 'sa', C['saudiara']),
 ('sr', 'sr', SR), ('sr', 'xk', C['kosovo']), ('sr', 'mk', C['northmac']),
 ('es', 'es', C['spain']), ('pt', 'pt', C['portugal']), ('be', 'be', BE), ('nl', 'nl', C['netherla']), ('ch', 'ch', C['switzerl']), ('dk', 'dk', DK), ('se', 'se', C['sweden']), ('no', 'no', C['norway']),
 ('ro', 'ro', RO), ('bg', 'bg', C['bulgaria']), ('gr', 'gr', C['greece']), ('al', 'al', C['albania']), ('me', 'me', C['monteneg']), ('lu', 'lu', C['luxembou']), ('ma', 'ma', C['morocco']),
 ('ad', 'ad', C['andorra']), ('li', 'li', C['liechten']), ('sm', 'sm', C['sanmarin']),
]

# ---- projection: spherical Lambert conformal conic, parallels 38/58 (a tidy Europe), centre 16E
R = math.radians
LON0, PH1, PH2, LAT0 = 16.0, 38.0, 58.0, 48.0
n = math.log(math.cos(R(PH1))/math.cos(R(PH2))) / math.log(math.tan(math.pi/4+R(PH2)/2)/math.tan(math.pi/4+R(PH1)/2))
F = math.cos(R(PH1))*math.tan(math.pi/4+R(PH1)/2)**n/n
rho = lambda lat: F/math.tan(math.pi/4+R(lat)/2)**n
rho0 = rho(LAT0)
def raw(lon, lat):
    t = n*R(lon-LON0); r = rho(lat)
    return r*math.sin(t), rho0 - r*math.cos(t)
# the sheet window (raw units) chosen from key points
keys = [(-9.9, 36.5), (-10.6, 52), (-9.0, 43.5), (4, 61.2), (14, 61.2), (30, 61.2), (41.5, 56), (41.5, 35.5), (36, 33.8), (10, 33.8), (-6, 35)]
xs, ys = zip(*[raw(*k) for k in keys])
X0, X1, Y0, Y1 = min(xs), max(xs), min(ys), max(ys)
padx, pady = (X1-X0)*0.012, (Y1-Y0)*0.012
X0 -= padx; X1 += padx; Y0 -= pady; Y1 += pady
W_M = 2.40
SC = W_M/(X1-X0)
H_M = (Y1-Y0)*SC
print('sheet', W_M, H_M, file=sys.stderr)
def prj(lon, lat):
    x, y = raw(lon, lat); return ((x-X0)*SC, (y-Y0)*SC)   # metres, x right, y up (north), origin lower-left
def prjgeom(g):
    if g.is_empty: return g
    if isinstance(g, Polygon):
        # densify long segments so the projection curves them
        def ring(r):
            pts = list(r.coords); o = []
            for (a, b) in zip(pts[:-1], pts[1:]):
                k = max(1, int(max(abs(b[0]-a[0]), abs(b[1]-a[1]))/0.25))
                for i in range(k): o.append(prj(a[0]+(b[0]-a[0])*i/k, a[1]+(b[1]-a[1])*i/k))
            return o
        ext = ring(g.exterior); holes = [ring(h) for h in g.interiors]
        return Polygon(ext, holes)
    if hasattr(g, 'geoms'): return unary_union([prjgeom(x) for x in g.geoms])
    return g
SHEET = box(0, 0, W_M, H_M)
units = []
for pw, key, g in UNITS:
    if g.is_empty: continue
    g = g.intersection(EXT)
    if g.is_empty: continue
    pg = prjgeom(g).intersection(SHEET)
    pg = pg.buffer(0)
    if pg.is_empty or pg.area < 2e-5: continue
    units.append((pw, key, pg))
def polys(g):
    if isinstance(g, Polygon): return [g]
    return [x for x in g.geoms if isinstance(x, Polygon)] if hasattr(g, 'geoms') else []
TOL = 0.0013
def chaikin(r, n=2):
    for _ in range(n):
        o = []
        for i in range(len(r)):
            a, b = r[i], r[(i+1) % len(r)]
            o.append((0.75*a[0]+0.25*b[0], 0.75*a[1]+0.25*b[1])); o.append((0.25*a[0]+0.75*b[0], 0.25*a[1]+0.75*b[1]))
        r = o
    return r
def enc(pg):
    out = []
    for p in polys(pg):
        if p.area < 0.0011: continue
        p = p.simplify(TOL, preserve_topology=True)
        if p.is_empty or not isinstance(p, Polygon): continue
        rings = [list(p.exterior.coords)[:-1]] + [list(h.coords)[:-1] for h in p.interiors if Polygon(h).area > 4e-5]
        rings = [chaikin(r) for r in rings]
        out.append([[ [round(x, 4), round(y, 4)] for x, y in r] for r in rings])
    return out
res = {'W': round(W_M, 4), 'H': round(H_M, 4), 'units': []}
for pw, key, g in units:
    res['units'].append({'power': pw, 'key': key, 'polys': enc(g)})
# power unions (slabs)
byp = {}
for pw, key, g in units: byp.setdefault(pw, []).append(g)
res['powers'] = {}
for pw, gs in byp.items():
    u = unary_union([x.buffer(0.0006) for x in gs]).buffer(-0.0006)
    res['powers'][pw] = enc(u)
# 1914 cities and places (lon, lat) -> metres
CITIES = [('Sarajevo', 18.41, 43.86), ('Belgrade', 20.46, 44.82), ('Vienna', 16.37, 48.21), ('Budapest', 19.04, 47.5), ('Prague', 14.42, 50.08), ('Berlin', 13.4, 52.52), ('Paris', 2.35, 48.86), ('London', -0.12, 51.5),
          ('Brussels', 4.35, 50.85), ('Warsaw', 21.01, 52.23), ('Kiev', 30.52, 50.45), ('Moscow', 37.62, 55.75), ('St Petersburg', 30.32, 59.94), ('Constantinople', 28.98, 41.01), ('Rome', 12.5, 41.9), ('Madrid', -3.7, 40.42),
          ('Lisbon', -9.14, 38.72), ('Bucharest', 26.1, 44.43), ('Sofia', 23.32, 42.7), ('Athens', 23.73, 37.98), ('Berne', 7.45, 46.95), ('Amsterdam', 4.9, 52.37), ('Copenhagen', 12.57, 55.68), ('Stockholm', 18.07, 59.33),
          ('Kristiania', 10.75, 59.91), ('Dublin', -6.26, 53.35), ('Edinburgh', -3.19, 55.95), ('Lemberg', 24.03, 49.84), ('Cracow', 19.94, 50.06), ('Trieste', 13.77, 45.65), ('Odessa', 30.73, 46.48), ('Munich', 11.58, 48.14),
          ('Hamburg', 9.99, 53.55), ('Cairo', 31.24, 30.04), ('Algiers', 3.06, 36.75), ('Tripoli', 13.19, 32.89), ('Tunis', 10.18, 36.8), ('Riga', 24.1, 56.95), ('Helsingfors', 24.94, 60.17), ('Baku', 49.9, 40.4), ('Tiflis', 44.8, 41.7)]
res['cities'] = [{'n': c[0], 'x': round(prj(c[1], c[2])[0], 4), 'y': round(prj(c[1], c[2])[1], 4), 'lon': c[1], 'lat': c[2]} for c in CITIES]
# graticule helper: projection params for the TS side
res['proj'] = {'lon0': LON0, 'p1': PH1, 'p2': PH2, 'lat0': LAT0, 'X0': X0, 'Y0': Y0, 'SC': SC}
js = json.dumps(res, separators=(',', ':'))
open(OUT, 'w').write('// GENERATED by scripts/ww1/make_europe1914.py from Natural Earth 1:50m (public domain, via films/coup/geodata.ts). Do not edit by hand.\n'
 '// Europe on 1 July 1914: modern countries regrouped into the 1914 powers, projected (Lambert conformal conic) to metres on the table sheet (x right, y NORTH, origin lower-left).\n'
 'export type Ring = [number, number][];\nexport type Poly = Ring[]; // [exterior, ...holes]\n'
 'export interface Unit { power: string; key: string; polys: Poly[] }\n'
 'export interface Europe { W: number; H: number; units: Unit[]; powers: Record<string, Poly[]>; cities: { n: string; x: number; y: number; lon: number; lat: number }[]; proj: { lon0: number; p1: number; p2: number; lat0: number; X0: number; Y0: number; SC: number } }\n'
 'export const EUROPE: Europe = ' + js + ' as unknown as Europe;\n')
print(len(js), 'bytes', {k: len(v) for k, v in res['powers'].items()}, file=sys.stderr)
