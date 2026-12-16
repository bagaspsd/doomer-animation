"""Shared projection for the coup map (mirrored by project() in src/films/coup/mapart.ts).
Lambert conformal conic, spherical, standard parallels 50N/68N, central meridian 95E.
Output: (u, v) in 0..1 of the map canvas, v down."""
import math
LON0 = 95.0
PHI1, PHI2 = 50.0, 68.0
LAT0 = 60.0
_r = math.radians
_n = math.log(math.cos(_r(PHI1)) / math.cos(_r(PHI2))) / math.log(math.tan(math.pi / 4 + _r(PHI2) / 2) / math.tan(math.pi / 4 + _r(PHI1) / 2))
_F = math.cos(_r(PHI1)) * math.tan(math.pi / 4 + _r(PHI1) / 2) ** _n / _n
def _rho(lat):
    return _F / math.tan(math.pi / 4 + _r(lat) / 2) ** _n
_rho0 = _rho(LAT0)
def raw(lon, lat):
    t = _n * _r(lon - LON0)
    r = _rho(lat)
    return r * math.sin(t), _rho0 - r * math.cos(t)  # x right, y up

# canvas extent in raw projected units (x right, y up)
X0, X1 = -1.00, 1.16
Y0, Y1 = -0.42, 0.52
ASPECT = (X1 - X0) / (Y1 - Y0)

def project(lon, lat):
    x, y = raw(lon, lat)
    return (x - X0) / (X1 - X0), (Y1 - y) / (Y1 - Y0)

def unproject_raw(x, y):
    d = _rho0 - y
    rho = math.hypot(x, d)
    th = math.atan2(x, d)
    lat = 2 * math.atan((_F / rho) ** (1 / _n)) - math.pi / 2
    return LON0 + math.degrees(th) / _n, math.degrees(lat)
