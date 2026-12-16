"""Bake the two independent strips of Azurea's daylight horizon. No scene render or network.

python3 tools/azurea-horizon.py    # numpy, scipy, Pillow with WebP
Azimuth -176..-16 degrees. Top half: cumulus, elevations 10..0; bottom: coast, 6..-4.
Channels are linear, premultiplied for filtering. RGB encodes coast reflectance; for clouds
R is the sunlit fraction, G the diffuse fraction. Alpha is coverage in both strips.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

OUT = Path(__file__).resolve().parents[1] / 'public/azurea/day-horizon.webp'
rng = np.random.default_rng(1612)
W, H = 4096, 256
PPD = W / 160
az = (np.arange(W, dtype=np.float32) + .5) / PPD - 176
el = (H - np.arange(H, dtype=np.float32)[:, None] - .5) / PPD


def noise(x, y):
    """Unit-variance field with x and y correlation lengths in degrees."""
    grid = rng.standard_normal((max(2, round(10/y)), round(160/x)), dtype=np.float32)
    return zoom(grid, (H/grid.shape[0], W/grid.shape[1]), order=1) * 1.5


def smooth(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def clouds():
    # Fair-weather banks dip low beside the sun path and build up to the right. Each
    # tower has a shared flat condensation level and smaller turrets breaking its outline.
    field = np.full((H, W), -10., dtype=np.float32)
    for start, end, height, base in [(-174,-150,2.8,1.75), (-146,-135,1.4,1.25),
            (-135,-122,.65,1.35), (-121,-112,.65,1.25), (-110,-100,1.35,1.65),
            (-101,-94,2.35,1.88), (-92,-74,1.55,2.6), (-72,-57,2.6,3.1), (-51,-18,2.6,2.25)]:
        for x in np.arange(start, end, .82):
            h = height * rng.uniform(.3, 1.22) * (.83 + .28*np.cos(x*.92))
            level = base + .16*np.sin(.35*x) + rng.normal(0,.09)
            for _ in range(10):
                r = h * rng.uniform(.12,.42)
                cx = x + rng.normal(0,.68)
                cy = level + h * rng.uniform(.06,.68)
                s = slice(*np.searchsorted(az,[cx-4,cx+4]))
                lobe = r - np.hypot((az[s]-cx)*.69, el-cy)
                field[:,s] = np.maximum(field[:,s], np.minimum(lobe, (el-level)*1.6))
    rough = .064*noise(.44,.23) + .036*noise(.14,.1) + .018*noise(.055,.05)
    field += rough
    a = smooth((field+.075)/.21) * smooth((el-.45)/1.55)
    # Brighter sunward rim and silver tops; cooler, thinner underbellies.
    dy, dx = np.gradient(gaussian_filter(np.maximum(field,-.4), 1.6))
    sun = smooth(.46 + 10*dy + 4*dx + .8*rough - .14*field)
    a *= .6 + .4*sun
    return np.stack((sun*a, a*(1-sun), np.zeros_like(a), a), axis=-1)


def coast():
    # Ridge profile, shoreline depression, distance (haze), and diffuse reflectance.
    # The nearer limestone points descend *below* the horizon; leave open water in
    # front of the more distant ridge instead of putting every hill on one straight line.
    layers = [
        ([(-176,0),(-157,1.1),(-141,1.45),(-134,.72),(-126,.48),(-118,.32),(-111,0)], .05, .13, [.37,.51,.70]),
        ([(-112,0),(-106,.42),(-99,.68),(-94,.78),(-84,1.55),(-66,2.45),(-48,1.6),(-27,2),(-16,0)], .09, .17, [.34,.48,.68]),
        ([(-176,0),(-168,2),(-161,1.5),(-157,.4),(-150,.22),(-147,-.38)], .4, .54, [.10,.22,.29]),
        ([(-104,-.45),(-101,.34),(-98,1.17),(-91,1.9),(-82,2.2),(-75,3.2),(-69,3.35),(-53,1.55),(-35,3.55),(-16,0)], .38, .43, [.14,.25,.35]),
        ([(-100.3,-1.56),(-99.7,-1.18),(-99.1,-1.4),(-98.4,-1.24),(-98,-.66),(-97.5,-.5),(-96.9,-.38),(-95.3,.05),(-94.2,.57),(-91,1.1),(-86,.75),(-82,1.84),(-73,1.55),(-64,2.65),(-48,.98),(-40,1.85),(-17,-1.4)], 1.48, .82, [.06,.124,.086]),
    ]
    y = el-4
    result = np.zeros((H,W,4),dtype=np.float32)
    for points, depth, near, base in layers:
        x,h = np.array(points).T
        top = np.interp(az,x,h,left=-5,right=-5).astype(np.float32)
        for scale,amp in [(1.5,.115),(.4,.068),(.12,.046),(.039,.028)]:
            knots = np.arange(-176, -15, scale)
            top += near*amp*np.interp(az, knots, rng.standard_normal(len(knots)))
        shore = -depth*(.89 + .085*np.sin(.8*az) + .035*np.cos(2.4*az))
        grain = noise(.055,.056)
        folds = noise(.39,1.25) + .6*noise(.14,.6) + .32*grain
        # Tilt the gullies up the hillside; break the cliff faces with beds and fissures.
        shifts = np.rint((7 + 6*np.sin(az*.35))*y + 1.4*noise(.4,.26)).astype(int)
        folds = np.take_along_axis(folds, (np.arange(W)+shifts) % W, axis=1)
        edge = .022*near*grain
        mask = smooth((top-y+edge)*PPD+.5)*smooth((y-shore+edge)*PPD+.5)
        scrub = np.clip(.76 + .27*noise(.42,.27) + .23*grain + .22*folds,.18,1.8)
        cliff = .28 + .19*noise(1.12,3) + .095*folds + .038*grain
        exposed = smooth((cliff-(y-shore)/np.maximum(top-shore,.01)) * 15) * near
        rock = np.clip(.64 + .26*folds + .065*noise(1,.08),.09,1.0)
        for k,alb in enumerate(base):
            lit = alb*scrub*(1-exposed) + rock*exposed*[1,.91,.81][k]
            lit = lit*near + (1-near)*[.34,.49,.72][k]
            result[:,:,k] += (lit-result[:,:,k])*mask
        result[:,:,3] += (1-result[:,:,3])*mask
    return result


if __name__ == '__main__':
    atlas = np.vstack((clouds(), coast()))
    atlas *= smooth(np.minimum(az+176, -16-az)/4)[None,:,None]
    # Keep zero RGB under transparent pixels: the shader samples premultiplied radiance.
    data = np.rint(np.clip(atlas,0,1)*255).astype('uint8')
    Image.fromarray(data).save(OUT, lossless=True, exact=True, method=6)
    if not np.array_equal(data, np.asarray(Image.open(OUT))):
        raise ValueError('WebP encoder changed the data channels; use Pillow with exact=True support')
    print(OUT, OUT.stat().st_size)
