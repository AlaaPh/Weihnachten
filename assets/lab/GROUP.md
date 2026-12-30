# DLWGroup: the structures of the group in the print lab

`assets/lab/group.js` holds the list and its rules, `group-waveguides.js` and `group-others.js` hold the structures. The print
lab shows them in the menu of free play ("Structures of the group"), modules 14 and 19 show some of them.
A structure is a GWL job **written for this site** from published numbers. It is not a file of the group, and no text may call it one.

| Family | Structures |
| --- | --- |
| Waveguide blocks | `honeycomb-block` (what a first visit to free play shows), `ssh-chain`, `quadrupole`, `zigzag-cores`, `diamond-chain`, `test-block` |
| Infiltration base | `infiltration-base` |
| Waveguides on glass | `coupler`, `y-splitter` |
| Photonic crystals | `chiral-woodpile`, `slab-in-woodpile`, `woodpile-wall` |
| Potentials for light | `photon-paraboloid`, `photon-double-well`, `photon-ssh` |
| Calibration surfaces | `cross-grating`, `radial-sine`, `siemens-star`, `chirp` |

## In a page or in node

```js
DLWGroup.list                       // all, in the order of the families
DLWGroup.get("ssh-chain")           // one; an old name of a practice piece gives the structure that took its place
PrintLab.player("box", { script: x.script, objective: x.objective, resist: x.resist, view: x.view, cut: x.cut, phase: "developed" });
PrintLabPage.openStructure("ssh-chain")            // in the lab; as a link: lab/index.html#example=ssh-chain
```

In node: `require("./group-waveguides.js"); require("./group-others.js"); require("./group.js").list`.

## Rules of an entry

The fields are described at the top of `group.js`. What a check or the page relies on:

* **The first line of the script is a comment that no other structure has.** The lab knows a structure by it, so the card
  "About this structure" comes back after a reload, for a copied link and for a changed job.
* Every number in `real` has a mark (`stated`, `computed`, `read`, `chosen`) and a place in the source. A number that the source
  does not give stays out, or is marked `chosen`. Where the job uses another value, `where` says so ("10 000 here").
* The power of a paper stands only with its reference (100 % = how many mW). The percents in the script belong to the simulator.
* Sources are published papers and published doctoral theses, and the method, the sizes and the success rates of
  A. Bayazeed's bachelor thesis. Nothing else.
* All sizes are `$variables` at the top of the script. `full` names the values that lead to the real sample.
* The hollow blocks are written with the finished sizes of the sample. The group wrote larger ones, because a block shrinks. The
  field `finished` says so, on the card and in the head of the print file. For a job that the visitor changed, the file says that the
  job it began from had finished sizes, and asks to check.
* `FindInterfaceAt 0` makes z count from the glass. The comment under it names the 0.5 that a print takes (not for the parts on a
  mirror: they are thinner than that).
* The job runs without a problem, stands in one piece, burns nowhere, has its holes open, and makes a print file.
* `cut` opens the picture where the structure can be understood. Without it, it must be clear from outside. `view` may hold a
  `target` as well (the infiltration base looks at its middle). Five seconds must do: a member of the group sees the picture and
  says what it is. What a block hides is not explained in the text, but shown: channels are cut along their row, cores upright
  through their middle, patterns level under the top.
* `labels` puts at most three words into the picture, each at a point of the print. They name what a colour or a title cannot show: the
  slab, the thick rod, the channel that swings out of its row. Text that repeats the title stays out.
* `ground: "mirror"` for a part that stands on a mirror (the potentials for light). The picture calls the ground so, and does not draw
  the parts of lines that run below its surface in the Developed view. The simulator still treats the mirror as glass.
* The dose field has at most about 1.2 million samples. The six waveguide blocks use nearly all of them; their samples are 0.08 to
  0.1 µm apart, and the first picture takes 3 to 6 s on a computer without a graphics card.

## Tests

`node tools/lab/test-group-waveguides.js` and `node tools/lab/test-group-others.js` (about half a minute each; a name runs one
structure): the numbers typed in a second time by hand, and each part measured in the dose field: radius, distance, lean and
openness of the channels, dose of the cores, shape of the surfaces. `test-group-view.js`: the cut, the menu, the card and the links in
a browser. `test-agree.js --only structures`: the page says one thing of each. `test-export.js`: the print files.

A new structure needs: an entry, its measurements in one of the two node tests, and a look at its picture at 1280 and 390 px.

## Left out

The box potential of 2025: a flat plate, 10 µm wide and 0.5 µm high, whose picture says nothing. In its place stands the paraboloid of
the same paper, in steps (dip-in) and smooth. The ridge of 2024 was written through the mirror; dip-in it would be one step.

The pair of lines that are written close together in time (Waller and von Freymann 2016): the simulator knows no diffusion, so both
lines would come out alike.
