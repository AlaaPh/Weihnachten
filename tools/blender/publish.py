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
    "chiral-woodpile": "eight layers of clear amber rods stacked on dark glass, each layer turned by 45 degrees against the one below, so that the stack winds upward like a screw.",
    "slab-in-woodpile": "a narrow amber tower on dark glass: tall bars at the foot, two crossed layers of rods, a deep orange solid plate, two more crossed layers of rods and short bars on top.",
    "silver-helices": "four polished silver ribbons wind upward side by side on black glass, two turns each, every one starting a quarter turn after its neighbour; the glass mirrors them.",
    "waveguide-couplers": "a slim amber bar lies on dark glass and curls upward at both ends in a quarter circle; light runs along its edges.",
    "helical-waveguides": "twenty-four tall posts on dark glass, each a bundle of seven fine amber lines, all leaning and bending slightly the same way; light from below makes them glow.",
    "waveguide-block": "a clear amber block with twelve round open channels, arranged in hexagons, stands on a low grid of crossed bars on dark glass.",
    "waveguide-infiltration": "a clear amber block on a grid of bars, cut open through a column of channels. Some channels hold a blue core over their full height, one is filled only half way, one is empty.",
    "infiltration-base": "the printed base with two liquids, seen from the side on dark glass. A clear amber block, cut in half, stands on a ring in the middle of a large cross. A deep blue liquid runs from a round drop through one open tunnel into its half of the ring and up its channels; a pale green liquid does the same from the other side. An amber wall keeps the two apart, and the middle row of channels stays empty.",
    "infiltration-base-empty": "the empty base from above, without the block: a round ring with a straight wall across its middle. Two bars run outward in line with the wall and end in stop crosses; two open tunnels lead into the ring from the other two sides, one to each half.",
    "box-potential": "a thin, perfectly flat square plate of amber polymer lies on a softly lit mirror.",
    "double-well": "two round amber pillars stand close together on a mirror; fine concentric rings from the writing path cover their tops.",
    "step-block": "a clear amber block on dark glass; one half of its top is a little higher than the other, with a sharp step between them.",
    "omega-antenna": "a wide, flat silver ring with a gap at the front lies on black glass and catches light along its rim.",
    "nickel-dot": "a flat round disc of grey nickel on black glass; the parallel lines it was written with show on its top and make its edge toothed.",
    "woodpile-12": "a low square stack of twelve layers of very fine amber rods, crossing at right angles, with light caught in the lattice.",
    "microdisc": "a thin amber disc rests like a table top on a round stem half as wide; ribs left by the writing lines run around its rim.",
    "hatching-blocks": "two clear amber blocks side by side on dark glass; fine lines from the writing path run over their tops, in one direction on one block and crossed on the other.",
    "test-cube": "a clear amber cube on dark glass, lit from below; the layers it was written in show as fine horizontal bands.",
    "line-grating": "thirteen thin parallel amber lines lie side by side on dark glass without touching.",
    "twisted-waveguide": "a long amber ribbon spans between two small blocks above dark glass; along its length it turns slowly from standing on edge to lying flat.",
    "hero": "four polished silver ribbons wind upward side by side on black glass at the right of the picture, two turns each; the space on the left is dark and empty.",
    "writing": "a woodpile of amber rods, half finished, inside dark liquid resist; a wide red cone of light narrows to a bright point at the end of the rod being written.",
}
BASE = ("Computed picture, not a photograph. Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020; some sizes are "
        "read from figures there or chosen by us. The surfaces are idealised%s.")
NOTE = {                            # what must stand next to the picture
    "infiltration-base": BASE % ", the drops and the curved liquid surfaces are drawn, and the colours only mark the two liquids",
    "infiltration-base-empty": BASE % " and the amber colour is stronger than in reality",
}
FILM_ALT = "Computed film: the four silver ribbons turn slowly through a quarter turn, after which the group looks the same again."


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
            "// What these pictures are: computed, not photographed. The shapes are the dose surfaces of the site's own\n"
            "// simulator, and for infiltration-base the drawn parts of assets/lab/base.js; the light is path-traced in Blender.\n"
            "// 'note' is the text that must stand next to a picture. See tools/blender/README.md.\n")
    (OUT / "index.js").write_text(head + "window.DLW_RENDERS = " + json.dumps(index, indent=2, ensure_ascii=False) + ";\n", encoding="utf-8")
    for f in sorted(OUT.glob("*.webp")):
        print(f.name, f.stat().st_size // 1000, "kB")


if __name__ == "__main__":
    main()
