"""Turns finished PNG renders into the web pictures and writes assets/renders/index.js.

    python tools/blender/publish.py <folder with <id>.png, hero.png, writing.png>

Pictures that are missing in the folder keep the files they already have. Needs Pillow.
"""
import json, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "renders"
P = "Computed picture: "
ALT = {
    "chiral-woodpile": "twelve layers of amber rods on dark glass, each layer turned by 45 degrees against the one below. On top the rods run slanted across the crystal.",
    "slab-in-woodpile": "an amber crystal on dark glass, wider than high. From the bottom: tall bars, two crossed layers of rods, a closed blue plate, two more crossed layers of rods, and wide bars on top.",
    "silver-helices": "four polished silver wires wind upward on black glass, two turns each, at the corners of a square. The wires are round, and every one starts a quarter turn after its neighbour.",
    "waveguide-couplers": "a thin amber bar on dark glass, seen from the side. On the left it stands upright on a small pad, bends over like the handle of a walking stick, comes down in a long soft curve and then lies flat on the glass.",
    "helical-block": "a clear amber block, cut open along a row of channels. Long open channels run from the top down to a grid of crossed bars; all lean the same way. On top one sees the round mouths of the channels behind the cut.",
    "waveguide-block": "a clear amber block with twelve round open channels, arranged in hexagons, stands on a low grid of crossed bars on dark glass.",
    "ssh-chain": "a flat long amber block, cut open along a row of upright channels. Four open channels show on each side of the cut face; in the middle the face is closed, because the middle channel stands off the row.",
    "quadrupole": "a low round amber tower with a raised rim. In its middle round and long oval holes form a square that stands on its corner; one more round hole stands beside the left corner. At its foot the tower has openings.",
    "zigzag": "a clear block on dark glass with four tall blue cylinders in it, upright, in a zigzag row.",
    "diamond-chain": "a clear block on dark glass with seven tall blue cylinders in it, upright. They form two diamonds that share one corner.",
    "y-splitter": "a thin amber bar lies on dark glass and forks smoothly into two bars, which bend apart and then run on side by side.",
    "waveguide-infiltration": "a clear amber block on a grid of bars, cut open through a column of channels. Some channels hold a blue core over their full height, one is filled only half way, one is empty.",
    "infiltration-base": "the printed base with two liquids, seen from the side on dark glass. A clear amber block, cut in half, stands on a ring in the middle of a large cross. A deep blue liquid runs from a round drop through one open tunnel into its half of the ring and up its channels; a pale green liquid does the same from the other side. An amber wall keeps the two apart, and the middle row of channels stays empty.",
    "infiltration-base-empty": "the empty base from above, without the block: a round ring with a straight wall across its middle. Two bars run outward in line with the wall and end in stop crosses; two open tunnels lead into the ring from the other two sides, one to each half.",
    "photon-chain": "two rows of flat round amber pillars on a mirror. In one row the pillars stand in ten pairs; in the other the first and the last pillar stand alone and the rest form nine pairs.",
    "cross-grating": "a flat amber block with four square pits, two by two, on dark glass.",
    "radial-sine": "a square amber plate, seen from one corner. Its top is a round wave, like the rings around a stone in water: five rings around a small tip in the middle.",
    "siemens-star": "a flat square amber plate with sixteen raised wedges that point to its middle like the rays of a star. Their edges are straight and sharp.",
    "omega-antenna": "the dark round end of a sensor head, seen from above. In the middle a green point of light in the end of a fibre; around it a silver ring, open at the front. From the opening two bright silver strips run left and right, get wider and end on the round ends of two silver wires.",
    "nickel-dot": "nine flat round discs of grey nickel in three rows on black glass.",
    "hero": "four polished silver wires wind upward side by side on black glass at the right of the picture, two turns each; the space on the left is dark and empty.",
    "writing": "a woodpile of amber rods, half finished, inside dark liquid resist; a wide red cone of light narrows to a bright point at the end of the rod being written.",
}
BASE = ("Computed picture, not a photograph. Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020; some sizes are "
        "read from figures there or chosen by us. The surfaces are idealised%s.")
# The pictures of shape.py. What they show stands next to them: not the surface of the simulator, but the sizes of the paper.
DRAWN = "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. "
NOTE = {                            # what must stand next to the picture
    "waveguide-couplers": DRAWN + "Behind the arch it shows 6 µm of the guide.",
    "y-splitter": DRAWN + "Before the fork it shows 5 µm of the guide, behind it 3 µm.",
    "zigzag": DRAWN + "It shows 4 cores and 15 µm of their 2 mm.",
    "diamond-chain": DRAWN + "It shows 2 of the 6 diamonds and 18 µm of the height.",
    "quadrupole": DRAWN + "It shows all 5 × 5 cells and the helper channel. The tower is 9 µm high here, the real one 1 mm, and the ring is drawn closer to the lattice than in the real sample.",
    "slab-in-woodpile": DRAWN + "It shows 14 × 14 µm of the crystal. The slab is blue only so that you find it: in reality all of it is one clear polymer.",
    "chiral-woodpile": DRAWN + "It shows 4 × 4 unit cells and 12 of the 80 layers.",
    "radial-sine": DRAWN + "The surface is calculated from the formula of the wave. It shows the whole field, 100 µm wide.",
    "siemens-star": DRAWN + "It shows the whole fine star, 40 µm wide, on its base of 4 µm. Drawn wedges meet in one point; printed ones melt together there.",
    "silver-helices": DRAWN + "The wire is round, with the thickness that the paper measured on another helix. Real silver is rougher and duller.",
    "nickel-dot": DRAWN + "It shows nine dots, 16 µm apart (chosen: the paper does not state the distance). Real nickel is grainier.",
    "omega-antenna": DRAWN + "Real silver is grainier. The colours of the fibre are chosen.",
    "infiltration-base": BASE % ", the drops and the curved liquid surfaces are drawn, and the colours only mark the two liquids",
    "infiltration-base-empty": BASE % " and the amber colour is stronger than in reality",
}
FILM_ALT = "Computed film: the four silver wires turn slowly through a quarter turn, after which the group looks the same again."


def save(im, name, width, limit):
    height = round(im.height * width / im.width)
    small = im.resize((width, height), Image.LANCZOS) if im.width != width else im
    for q in range(92, 40, -3):
        small.save(OUT / name, "WEBP", quality=q, method=6)
        if (OUT / name).stat().st_size <= limit:
            break
    return "assets/renders/" + name


def main():
    src = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    index = {}
    for f in OUT.glob("*-640.webp"):                        # a model that was taken out takes its pictures along
        if f.name[:-9] not in ALT:
            for g in OUT.glob(f.name[:-9] + "-*.webp"):
                g.unlink()
    for name, alt in ALT.items():
        png = src / f"{name}.png"
        wide = 2400 if name == "hero" else 1600
        if png.exists():
            im = Image.open(png).convert("RGB")
            if im.width >= wide:
                save(im, f"{name}-{wide}.webp", wide, (420 if wide == 2400 else 245) * 1000)
            if wide == 2400 and im.width >= 1600:
                save(im, f"{name}-1600.webp", 1600, 245000)
            save(im, f"{name}-640.webp", 640, 44000)
        small = OUT / f"{name}-640.webp"
        if small.exists():
            large = OUT / f"{name}-{wide}.webp"
            index[name] = {"large": "assets/renders/" + (large if large.exists() else small).name,
                           "small": "assets/renders/" + small.name, "alt": P + alt}
            if name in NOTE:
                index[name]["note"] = NOTE[name]
            if (OUT / f"{name}-1600.webp").exists() and wide == 2400:
                index[name]["medium"] = f"assets/renders/{name}-1600.webp"
    film, first = OUT / "hero.mp4", src / "film" / "0000.png"
    if first.exists():
        save(Image.open(first).convert("RGB"), "hero-film-poster.webp", 1280, 150000)
    index["film"] = {"src": "assets/renders/hero.mp4", "poster": "assets/renders/hero-film-poster.webp", "alt": FILM_ALT} if film.exists() else None
    head = ("// Written by tools/blender/publish.py; do not edit by hand. Paths are relative to the site's root.\n"
            "// What these pictures are: computed, not photographed. The shapes are the dose surfaces of the site's own simulator, or\n"
            "// drawn from the sizes of the paper (tools/blender/shape.py), or, for infiltration-base, the parts of assets/lab/base.js;\n"
            "// the light is path-traced in Blender.\n"
            "// 'note' is the text that must stand next to a picture. See tools/blender/README.md.\n")
    (OUT / "index.js").write_text(head + "window.DLW_RENDERS = " + json.dumps(index, indent=2, ensure_ascii=False) + ";\n", encoding="utf-8")
    for f in sorted(OUT.glob("*.webp")):
        print(f.name, f.stat().st_size // 1000, "kB")


if __name__ == "__main__":
    main()
