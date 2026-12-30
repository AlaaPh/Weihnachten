/* DLWGroup: the structures of the research group in the print lab.
 *
 * A list of structures that the group of G. von Freymann (RPTU, before: TU Kaiserslautern) made with
 * direct laser writing, each as a GWL job written for this site, with its paper, its real sizes and a
 * plain sentence on what was chosen here. The jobs are not the files of the group.
 *
 * This file is only the list and its rules. The structures are in group-waveguides.js and
 * group-others.js; both add to the same list. No DOM; runs in node too:
 *   require("./group-waveguides.js"); require("./group-others.js"); require("./group.js").list
 *
 * One entry (all texts in simple English, all lengths in µm):
 *   id        "ssh-chain"
 *   title     "SSH chain of channels"
 *   family    one of DLWGroup.families
 *   note      one sentence for the menu: what it is
 *   what      two or three sentences: what one sees, and how the light or the liquid uses it
 *   how       "holes" | "cores" | "solid": channels in a block that is filled later; cores written with more
 *             power inside a weaker block; or a part that is used as it is written
 *   paper     { names, title, venue, year, url }, and optionally more: [ the same ]
 *   real      [ { what, value, unit, mark, where } ]  mark: "stated" | "computed" | "read" (read from a
 *             picture of the source) | "chosen" (by this site: the source does not give it)
 *   section   one or two sentences: which part of the real sample the job writes, and what is different
 *   full      [ { name: "$height", value: 833, note } ]  the values that lead from this section to the real sample
 *   finished  (optional) the job writes the finished sizes of a sample that the group wrote larger, because it shrinks:
 *             one to three sentences for the card and for the head of the print file
 *   script    the job. Every size is a $variable at its top, with the real value in its comment
 *   objective, resist   the machine it is written for
 *   cut       { axis: "x"|"y"|"z", at } or null: where the picture is cut open when the job is loaded
 *   labels    (optional) at most three words at places of the picture: [{ at: [x, y, z] in µm, z from the glass, text: up to 24
 *             letters, side: "left" | "right" }]
 *   view      options of the picture (azimuth, elevation, zoom, target), or null
 *   ground    (optional) "mirror": what the sample stands on, when it is not glass. The picture then calls it so, and the
 *             parts of lines that run below its surface are drawn in the Writing view only
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DLWGroup = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var families = [
    { id: "waveguides", title: "Waveguide blocks", note: "Channels in a block, filled afterwards, or stronger cores in a weaker block." },
    { id: "base", title: "Infiltration base", note: "The printed base that leads liquids into the channels from below." },
    { id: "chip", title: "Waveguides on glass", note: "Free polymer guides with couplers." },
    { id: "crystals", title: "Photonic crystals", note: "Woodpiles, straight and chiral." },
    { id: "potentials", title: "Potentials for light", note: "Small landscapes on a mirror that hold a gas of photons." },
    { id: "surfaces", title: "Calibration surfaces", note: "Measuring standards for microscopes." },
    { id: "tests", title: "Test prints", note: "What the group writes to learn about the process." },
  ];
  var order = families.map(function (f) { return f.id; });
  var list = [];
  /* old names of examples that were taken out: a link to them opens the structure that took their place */
  var aliases = { "woodpile": "woodpile-wall", "bridge": "coupler", "helix": "radial-sine", "wg-bend": "coupler", "wg-row": "ssh-chain", "wg-helix": "honeycomb-block", "wg-honeycomb": "honeycomb-block", "wg-block": "honeycomb-block" };

  function get(id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return aliases[id] && aliases[id] !== id ? get(aliases[id]) : null;
  }
  function add(x) {
    ["id", "title", "family", "note", "what", "how", "paper", "real", "section", "full", "script", "objective", "resist"].forEach(function (k) {
      if (!x || x[k] == null) throw new Error("DLWGroup: " + ((x && x.id) || "a structure") + " has no " + k);
    });
    if (order.indexOf(x.family) < 0) throw new Error("DLWGroup: unknown family " + x.family);
    if (list.some(function (y) { return y.id === x.id; })) throw new Error("DLWGroup: twice " + x.id);
    list.push(x);
    var at = list.map(function (y, i) { return { y: y, i: i }; });
    at.sort(function (a, b) { return order.indexOf(a.y.family) - order.indexOf(b.y.family) || a.i - b.i; });
    at.forEach(function (a, i) { list[i] = a.y; });
    return x;
  }
  return { version: "1.0", families: families, list: list, aliases: aliases, add: add, get: get };
});
