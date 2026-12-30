"""Composition of each picture: material, grid, camera and light. Lengths in µm, angles in degrees.

az, el   camera direction (0 = from +x, 90 = from +y); lens in mm on a 36 mm sensor
fill     share of the picture the structure may take (width, height); at = where its middle sits (0..1)
dof      half angle of the camera's aperture cone: 0 sharp everywhere; focus 0 = middle, 1 = nearest point
key, rim, back, top   light powers relative to the preset light rig; tint = absorption per µm (polymer)
warm     colour of the lamp on the right; neutral where the colour of the metal itself is to be judged
lift     height of the rear lamp above the camera's line of sight; glow = lamp under the glass slide
side     where the key lamp stands, counted from the camera; light turns the whole rig
haze     share of the light that the polymer scatters like a matte body of the colour tone (0 = quite clear)
slide    roughness of the glass slide; bed = its colour
cut      (axis, place in µm, side that stays: -1 = smaller values, 1 = larger ones): the picture is cut open there,
         at the place the showcase entry names; the camera looks at the cut face
ground   the matte share of the cut face, and face = its colour
cores    (level, shine, smooth): a second body inside the first, where the net dose is above this level: the strongly
         written cores; shine = light of their own, smooth = filter in nm. The block around them is clear (CLEAR)
az of a showcase model is near the azimuth of its view in assets/showcase-data.js minus 90, so that picture and 3D view agree
"""

BASE = dict(material="polymer", cell=0.05, smooth_nm=25, rounds=12, az=30, el=20, lens=85, fill=(.74, .74), at=(.5, .5),
            dof=.9, focus=.45, key=1.0, rim=1.0, back=1.0, top=1.0, light=0, lift=46, glow=.6, tint=.35, rough=.12, floor="glass",
            ior=1.52, haze=0, tone=(.95, .62, .26), ground=.6, face=(.95, .62, .26), slide=.07, side=-40, bed=(.004, .005, .009), spin=0, exposure=0.0, warm=(1, .74, .50), dark=(.0062, .0072, .0128))

AMBER, NIGHT = (1, .47, .08), (.012, .016, .03)     # the matte share of an amber body; a glass slide that still shows as dark blue
CLEAR = dict(ior=1.07, smooth_nm=110, rounds=60, tint=.002, haze=.055, tone=(.7, .8, 1), glow=0, rough=.05, slide=.3, bed=(.015, .02, .038), back=2.4, rim=2.5, key=1.8)  # a clear block with cores
CUT = dict(tint=.4, glow=.35, rough=.06, haze=.22, tone=(1, .46, .08), ground=.8, face=(1, .64, .27), key=8.5, side=35, bed=NIGHT, back=2.6, rim=1.5)  # a block that is cut open

PRESETS = {
    "chiral-woodpile": dict(cell=.05, az=24, el=30, tint=1.0, back=1.8, rim=1.3, fill=(.64, .84), at=(.5, .48)),
    "slab-in-woodpile": dict(cell=.05, az=28, el=11, tint=.6, back=1.5, rim=1.3, fill=(.6, .82), at=(.5, .47)),
    "silver-helices": dict(material="silver", cell=.018, smooth_nm=40, rounds=80, az=27, el=13, rough=.14, fill=(.6, .84), lens=70),
    "waveguide-couplers": dict(cell=.05, az=52, el=15, tint=1.6, back=2.2, rim=1.6, fill=(.8, .74), lens=50),
    "helical-block": dict(cell=.045, az=-26, el=31, cut=("x", .55, -1), **CUT, exposure=.12, fill=(.62, .9), lens=60, dof=.35),
    "waveguide-block": dict(cell=.045, az=-118, el=30, tint=.36, glow=.45, rough=.06, back=2.6, rim=1.5, key=1.25, fill=(.66, .88), lens=60, dof=.4),
    "ssh-chain": dict(cell=.045, az=-114, el=33, cut=("y", 0, 1), **dict(CUT, tint=.75, glow=.6), exposure=.25, fill=(.88, .82), lens=60, dof=.35),
    "quadrupole": dict(cell=.045, az=-104, el=44, tint=.6, glow=.2, rough=.06, haze=.4, tone=AMBER, back=2.4, rim=1.5, key=3.2, bed=NIGHT, exposure=.25, fill=(.7, .88), lens=60, dof=.4),
    "zigzag": dict(cell=.05, az=-110, el=36, cores=(4, .05, 80), **CLEAR, fill=(.86, .78), lens=60, dof=.35),
    "diamond-chain": dict(cell=.06, az=-108, el=40, cores=(4, .05, 80), **CLEAR, fill=(.82, .84), lens=60, dof=.35),
    "y-splitter": dict(cell=.05, smooth_nm=50, rounds=40, az=-138, el=37, tint=1.6, glow=1.2, haze=.26, tone=AMBER, back=2.2, rim=1.6, key=2.6, bed=(.01, .013, .025), fill=(.92, .8), lens=50, dof=.5),
    "waveguide-infiltration": dict(cell=.045, smooth_nm=60, rounds=40, az=33, el=28, tint=.45, glow=.55, rough=.1, haze=.36, tone=(1, .46, .08), ground=.82, face=(1, .64, .27), bed=NIGHT, back=3.0, rim=1.7, key=8, side=-38, lift=60, core=.97, fill=(.84, .92), at=(.5, .48), lens=60, dof=.3),   # infiltration.py
    "box-potential": dict(cell=.05, az=27, el=24, tint=2.6, floor="mirror", lens=60, fill=(.76, .6), back=.42, lift=4),
    "photon-chain": dict(cell=.03, smooth_nm=20, az=-126, el=40, tint=.9, haze=.45, tone=(1, .5, .1), floor="mirror", key=12, back=.15, rim=2.4, lift=4, exposure=.12, fill=(.92, .8), lens=50, dof=.5),
    "cross-grating": dict(cell=.06, smooth_nm=40, az=-62, el=36, tint=1.2, glow=.25, rough=.06, haze=.52, tone=AMBER, back=2.5, rim=1.5, key=3.8, bed=NIGHT, exposure=.22, lift=44, fill=(.8, .84), lens=60, dof=.4),
    "radial-sine": dict(cell=.06, smooth_nm=130, rounds=80, az=-58, el=41, tint=.7, glow=.2, rough=.32, haze=.5, tone=AMBER, back=2.5, rim=1.8, key=5, side=-85, bed=NIGHT, lift=44, fill=(.8, .84), lens=60, dof=.4),
    "siemens-star": dict(cell=.04, az=-70, el=42, tint=.7, glow=.3, rough=.06, haze=.32, tone=AMBER, back=2.5, rim=1.5, key=5, light=20, bed=NIGHT, lift=44, fill=(.76, .86), lens=60, dof=.4),
    "step-block": dict(cell=.045, az=52, el=24, tint=.42, glow=.2, rough=.05, back=2.6, rim=1.4, lift=42, fill=(.7, .66), at=(.5, .47)),
    "omega-antenna": dict(material="silver", cell=.12, smooth_nm=130, az=-68, el=24, rough=.18, lift=44, key=2.6, rim=1.3, back=2.0, fill=(.84, .7), lens=60),
    "nickel-dot": dict(material="nickel", cell=.03, smooth_nm=20, az=48, el=24, rough=.2, warm=(1, .96, .92), light=13, key=.7, rim=1.2, back=1.4, fill=(.74, .6)),
}
# the hero turns: four helices, each a quarter turn after the last, look the same again after 90 degrees
PRESETS["hero"] = dict(PRESETS["silver-helices"], id="silver-helices", spin=1, el=9, dof=.7, fill=(.60, .93), at=(.67, .49))

# the previews of the course on the home page (2:1, 960 x 480): the job each module opens with
PRESETS.update({
    "01-what-is-dlw": dict(cell=.03, az=20, el=12, tint=6.5, back=2.2, rim=1.7, fill=(.6, .9), dof=.6),
    "03-voxel": dict(cell=.008, smooth_nm=10, az=30, el=9, tint=7.0, back=2.2, rim=1.9, glow=1.0, fill=(.6, .8), dof=.4),
    "04-threshold": dict(cell=.02, smooth_nm=15, az=38, el=16, tint=14.0, glow=1.0, back=1.9, rim=1.4, dof=.5, fill=(.84, .7), lens=50),
    "08-slicing-hatching": dict(cell=.03, az=30, el=17, tint=1.3, glow=.6, back=1.6, fill=(.7, .8)),
    "10-proximity-dose": dict(cell=.02, smooth_nm=15, az=28, el=26, tint=8.0, glow=.9, back=1.7, rim=1.3, fill=(.9, .86), lens=60),
    "11-development": dict(cell=.02, smooth_nm=15, az=30, el=20, tint=10.0, glow=.9, back=1.8, rim=1.4, fill=(.84, .84), lens=50, dof=.6),
    "13-resolution": dict(cell=.014, smooth_nm=12, az=14, el=16, tint=14.0, glow=1.0, back=1.9, rim=1.4, fill=(.86, .8), lens=45, dof=.7),
    "14-structures": dict(cell=.03, az=31, el=22, tint=3.0, haze=.22, tone=AMBER, back=1.8, rim=1.3, key=2.5, dof=.5, fill=(.74, .86)),
})

# the two-liquid base (base.py). look = the point in the middle of the picture, wide = µm across the picture there,
# R = size of the light rig, reach = how far the lamp below shines (in R), aim = height the lamps point at; drop, ahead, push, pull, wet = the shape of the liquids;
# ink = colour, share of clear transmission, light of its own (the colours only mark the two liquids)
PRESETS["infiltration-base"] = dict(rounds=18, az=34, el=36, lens=70, look=(30, 4, 30), wide=705, shift=(0, 0), near=20, dof=.2,
    tint=.036, amber=(1, .76, .22), below=(1, .71, .38), glow=.36, reach=1.7, rough=.04, back=3.4, rim=2.4, key=2.6, lift=46, R=300, aim=40,
    bounces=20, exposure=.45, drop=38, ahead=.85, push=.05, pull=.05, wet=.4, steps=1500,
    inkA=((.01, .07, .85), .93, .07), inkB=((.34, .95, .52), .92, .06))
PRESETS["infiltration-base-empty"] = dict(PRESETS["infiltration-base"], el=47, az=-56, look=(2, -4, 0), wide=690, lift=70, top=0, near=0, glow=.4, back=2.2, rim=3.0)


def get(name):
    p = dict(BASE, id=name)
    p.update(PRESETS[name])
    return p
