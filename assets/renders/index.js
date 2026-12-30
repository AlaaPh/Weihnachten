// Written by tools/blender/publish.py; do not edit by hand. Paths are relative to the site's root.
// What these pictures are: computed, not photographed. The shapes are the dose surfaces of the site's own simulator, or
// drawn from the sizes of the paper (tools/blender/shape.py), or, for infiltration-base, the parts of assets/lab/base.js;
// the light is path-traced in Blender.
// 'note' is the text that must stand next to a picture. See tools/blender/README.md.
window.DLW_RENDERS = {
  "chiral-woodpile": {
    "large": "assets/renders/chiral-woodpile-1600.webp",
    "small": "assets/renders/chiral-woodpile-640.webp",
    "alt": "Computed picture: twelve layers of amber rods on dark glass, each layer turned by 45 degrees against the one below. On top the rods run slanted across the crystal.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows 4 × 4 unit cells and 12 of the 80 layers."
  },
  "slab-in-woodpile": {
    "large": "assets/renders/slab-in-woodpile-1600.webp",
    "small": "assets/renders/slab-in-woodpile-640.webp",
    "alt": "Computed picture: an amber crystal on dark glass, wider than high. From the bottom: tall bars, two crossed layers of rods, a closed blue plate, two more crossed layers of rods, and wide bars on top.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows 14 × 14 µm of the crystal. The slab is blue only so that you find it: in reality all of it is one clear polymer."
  },
  "silver-helices": {
    "large": "assets/renders/silver-helices-1600.webp",
    "small": "assets/renders/silver-helices-640.webp",
    "alt": "Computed picture: four polished silver wires wind upward on black glass, two turns each, at the corners of a square. The wires are round, and every one starts a quarter turn after its neighbour.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. The wire is round, with the thickness that the paper measured on another helix. Real silver is rougher and duller."
  },
  "waveguide-couplers": {
    "large": "assets/renders/waveguide-couplers-1600.webp",
    "small": "assets/renders/waveguide-couplers-640.webp",
    "alt": "Computed picture: a thin amber bar on dark glass, seen from the side. On the left it stands upright on a small pad, bends over like the handle of a walking stick, comes down in a long soft curve and then lies flat on the glass.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. Behind the arch it shows 6 µm of the guide."
  },
  "helical-block": {
    "large": "assets/renders/helical-block-1600.webp",
    "small": "assets/renders/helical-block-640.webp",
    "alt": "Computed picture: a clear amber block, cut open along a row of channels. Long open channels run from the top down to a grid of crossed bars; all lean the same way. On top one sees the round mouths of the channels behind the cut."
  },
  "waveguide-block": {
    "large": "assets/renders/waveguide-block-1600.webp",
    "small": "assets/renders/waveguide-block-640.webp",
    "alt": "Computed picture: a clear amber block with twelve round open channels, arranged in hexagons, stands on a low grid of crossed bars on dark glass."
  },
  "ssh-chain": {
    "large": "assets/renders/ssh-chain-1600.webp",
    "small": "assets/renders/ssh-chain-640.webp",
    "alt": "Computed picture: a flat long amber block, cut open along a row of upright channels. Four open channels show on each side of the cut face; in the middle the face is closed, because the middle channel stands off the row."
  },
  "quadrupole": {
    "large": "assets/renders/quadrupole-1600.webp",
    "small": "assets/renders/quadrupole-640.webp",
    "alt": "Computed picture: a low round amber tower with a raised rim. In its middle round and long oval holes form a square that stands on its corner; one more round hole stands beside the left corner. At its foot the tower has openings.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows all 5 × 5 cells and the helper channel. The tower is 9 µm high here, the real one 1 mm, and the ring is drawn closer to the lattice than in the real sample."
  },
  "zigzag": {
    "large": "assets/renders/zigzag-1600.webp",
    "small": "assets/renders/zigzag-640.webp",
    "alt": "Computed picture: a clear block on dark glass with four tall blue cylinders in it, upright, in a zigzag row.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows 4 cores and 15 µm of their 2 mm."
  },
  "diamond-chain": {
    "large": "assets/renders/diamond-chain-1600.webp",
    "small": "assets/renders/diamond-chain-640.webp",
    "alt": "Computed picture: a clear block on dark glass with seven tall blue cylinders in it, upright. They form two diamonds that share one corner.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows 2 of the 6 diamonds and 18 µm of the height."
  },
  "y-splitter": {
    "large": "assets/renders/y-splitter-1600.webp",
    "small": "assets/renders/y-splitter-640.webp",
    "alt": "Computed picture: a thin amber bar lies on dark glass and forks smoothly into two bars, which bend apart and then run on side by side.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. Before the fork it shows 5 µm of the guide, behind it 3 µm."
  },
  "waveguide-infiltration": {
    "large": "assets/renders/waveguide-infiltration-1600.webp",
    "small": "assets/renders/waveguide-infiltration-640.webp",
    "alt": "Computed picture: a clear amber block on a grid of bars, cut open through a column of channels. Some channels hold a blue core over their full height, one is filled only half way, one is empty."
  },
  "infiltration-base": {
    "large": "assets/renders/infiltration-base-1600.webp",
    "small": "assets/renders/infiltration-base-640.webp",
    "alt": "Computed picture: the printed base with two liquids, seen from the side on dark glass. A clear amber block, cut in half, stands on a ring in the middle of a large cross. A deep blue liquid runs from a round drop through one open tunnel into its half of the ring and up its channels; a pale green liquid does the same from the other side. An amber wall keeps the two apart, and the middle row of channels stays empty.",
    "note": "Computed picture, not a photograph. Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020; some sizes are read from figures there or chosen by us. The surfaces are idealised, the drops and the curved liquid surfaces are drawn, and the colours only mark the two liquids."
  },
  "infiltration-base-empty": {
    "large": "assets/renders/infiltration-base-empty-1600.webp",
    "small": "assets/renders/infiltration-base-empty-640.webp",
    "alt": "Computed picture: the empty base from above, without the block: a round ring with a straight wall across its middle. Two bars run outward in line with the wall and end in stop crosses; two open tunnels lead into the ring from the other two sides, one to each half.",
    "note": "Computed picture, not a photograph. Rebuilt after A. Bayazeed, bachelor thesis, TU Kaiserslautern, 2020; some sizes are read from figures there or chosen by us. The surfaces are idealised and the amber colour is stronger than in reality."
  },
  "photon-chain": {
    "large": "assets/renders/photon-chain-1600.webp",
    "small": "assets/renders/photon-chain-640.webp",
    "alt": "Computed picture: two rows of flat round amber pillars on a mirror. In one row the pillars stand in ten pairs; in the other the first and the last pillar stand alone and the rest form nine pairs."
  },
  "cross-grating": {
    "large": "assets/renders/cross-grating-1600.webp",
    "small": "assets/renders/cross-grating-640.webp",
    "alt": "Computed picture: a flat amber block with four square pits, two by two, on dark glass."
  },
  "radial-sine": {
    "large": "assets/renders/radial-sine-1600.webp",
    "small": "assets/renders/radial-sine-640.webp",
    "alt": "Computed picture: a square amber plate, seen from one corner. Its top is a round wave, like the rings around a stone in water: five rings around a small tip in the middle.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. The surface is calculated from the formula of the wave. It shows the whole field, 100 µm wide."
  },
  "siemens-star": {
    "large": "assets/renders/siemens-star-1600.webp",
    "small": "assets/renders/siemens-star-640.webp",
    "alt": "Computed picture: a flat square amber plate with sixteen raised wedges that point to its middle like the rays of a star. Their edges are straight and sharp.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows the whole fine star, 40 µm wide, on its base of 4 µm. Drawn wedges meet in one point; printed ones melt together there."
  },
  "omega-antenna": {
    "large": "assets/renders/omega-antenna-1600.webp",
    "small": "assets/renders/omega-antenna-640.webp",
    "alt": "Computed picture: the dark round end of a sensor head, seen from above. In the middle a green point of light in the end of a fibre; around it a silver ring, open at the front. From the opening two bright silver strips run left and right, get wider and end on the round ends of two silver wires.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. Real silver is grainier. The colours of the fibre are chosen."
  },
  "nickel-dot": {
    "large": "assets/renders/nickel-dot-1600.webp",
    "small": "assets/renders/nickel-dot-640.webp",
    "alt": "Computed picture: nine flat round discs of grey nickel in three rows on black glass.",
    "note": "It is drawn from the sizes on this card, not from the simulator, so it shows no traces of the lines. It shows nine dots, 16 µm apart (chosen: the paper does not state the distance). Real nickel is grainier."
  },
  "hero": {
    "large": "assets/renders/hero-2400.webp",
    "small": "assets/renders/hero-640.webp",
    "alt": "Computed picture: four polished silver wires wind upward side by side on black glass at the right of the picture, two turns each; the space on the left is dark and empty.",
    "medium": "assets/renders/hero-1600.webp"
  },
  "writing": {
    "large": "assets/renders/writing-1600.webp",
    "small": "assets/renders/writing-640.webp",
    "alt": "Computed picture: a woodpile of amber rods, half finished, inside dark liquid resist; a wide red cone of light narrows to a bright point at the end of the rod being written."
  },
  "film": {
    "src": "assets/renders/hero.mp4",
    "poster": "assets/renders/hero-film-poster.webp",
    "alt": "Computed film: the four silver wires turn slowly through a quarter turn, after which the group looks the same again."
  }
};
