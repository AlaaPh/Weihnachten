"""Composition of each picture: material, grid, camera and light. Lengths in µm, angles in degrees.

az, el   camera direction (0 = from +x, 90 = from +y); lens in mm on a 36 mm sensor
fill     share of the picture the structure may take (width, height); at = where its middle sits (0..1)
dof      half angle of the camera's aperture cone: 0 sharp everywhere; focus 0 = middle, 1 = nearest point
key, rim, back, top   light powers relative to the preset light rig; tint = absorption per µm (polymer)
warm     colour of the lamp on the right; neutral where the colour of the metal itself is to be judged
lift     height of the rear lamp above the camera's line of sight; glow = lamp under the glass slide
"""

BASE = dict(material="polymer", cell=0.05, smooth_nm=25, rounds=12, az=30, el=20, lens=85, fill=(.74, .74), at=(.5, .5),
            dof=.9, focus=.45, key=1.0, rim=1.0, back=1.0, top=1.0, light=0, lift=46, glow=.6, tint=.35, rough=.12, floor="glass",
            spin=0, exposure=0.0, warm=(1, .74, .50), dark=(.0062, .0072, .0128))

PRESETS = {
    "chiral-woodpile": dict(cell=.05, az=24, el=30, tint=1.0, back=1.8, rim=1.3, fill=(.64, .84), at=(.5, .48)),
    "slab-in-woodpile": dict(cell=.05, az=28, el=11, tint=.6, back=1.5, rim=1.3, fill=(.6, .82), at=(.5, .47)),
    "silver-helices": dict(material="silver", cell=.018, smooth_nm=40, rounds=80, az=27, el=13, rough=.14, fill=(.6, .84), lens=70),
    "waveguide-couplers": dict(cell=.05, az=52, el=15, tint=1.6, back=2.2, rim=1.6, fill=(.8, .74), lens=50),
    "helical-waveguides": dict(cell=.04, az=90, el=56, tint=4.0, glow=1.1, back=1.8, rim=.7, fill=(.62, .92), lens=45, focus=.95, dof=.5),
    "waveguide-block": dict(cell=.045, az=-118, el=30, tint=.36, glow=.45, rough=.06, back=2.6, rim=1.5, key=1.25, fill=(.66, .88), lens=60, dof=.4),
    "waveguide-infiltration": dict(cell=.045, smooth_nm=60, rounds=40, az=33, el=28, tint=.45, glow=.55, rough=.1, back=3.0, rim=1.7, key=2.6, lift=60, core=.97, fill=(.84, .92), at=(.5, .48), lens=60, dof=.3),   # infiltration.py
    "box-potential": dict(cell=.05, az=27, el=24, tint=2.6, floor="mirror", lens=60, fill=(.76, .6), back=.42, lift=4),
    "double-well": dict(cell=.015, smooth_nm=12, az=66, el=24, tint=2.2, floor="mirror", fill=(.74, .6), back=.26, lift=4),
    "step-block": dict(cell=.045, az=52, el=24, tint=.42, glow=.2, rough=.05, back=2.6, rim=1.4, lift=42, fill=(.7, .66), at=(.5, .47)),
    "omega-antenna": dict(material="silver", cell=.12, smooth_nm=130, az=-68, el=24, rough=.18, lift=44, key=2.6, rim=1.3, back=2.0, fill=(.84, .7), lens=60),
    "nickel-dot": dict(material="nickel", cell=.03, smooth_nm=20, az=48, el=24, rough=.2, warm=(1, .96, .92), light=13, key=.7, rim=1.2, back=1.4, fill=(.74, .6)),
    "woodpile-12": dict(cell=.06, az=36, el=17, tint=1.9, glow=.5, rim=1.2, dof=.4, focus=.8, fill=(.94, .8), lens=60),
    "microdisc": dict(cell=.075, az=30, el=11, tint=.35, lift=26, fill=(.78, .72), at=(.5, .46), lens=70),
    "hatching-blocks": dict(cell=.055, az=58, el=20, tint=.42, glow=.2, rough=.05, back=2.4, lift=38, fill=(.84, .7)),
    "test-cube": dict(cell=.035, az=31, el=19, tint=.45, glow=.5, fill=(.6, .7)),
    "line-grating": dict(cell=.025, smooth_nm=15, az=40, el=30, tint=4.0, glow=.8, rough=.06, back=2.6, lift=44, rim=1.8, dof=.5, fill=(.8, .7), lens=50),
    "twisted-waveguide": dict(cell=.08, smooth_nm=40, az=42, el=16, tint=.7, back=1.6, rim=1.4, dof=.3, focus=.4, fill=(.9, .8), lens=35),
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
    "14-structures": dict(cell=.03, az=31, el=22, tint=3.0, back=1.8, rim=1.3, fill=(.74, .86)),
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
