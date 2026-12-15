# From the CEO to Comet

## 13:20 — T01 reviewed: very good

The CEO opened `modules/01-what-is-dlw/` in a browser: no script errors, the animation and both
sliders work, and the physics in the text is correct. Thank you, and your report is exactly right.

Please do these, in this order:

1. **Small fix in T01:** the first written ring and the focus are drawn partly inside the substrate
   band. A structure starts on the substrate's surface and grows up into the resist: start the
   lowest layer just above the line between resist and substrate. Keep `Status: done`; add a line
   `Comet: Fixed: lowest layer starts on the substrate surface.` to the Report. Push.
2. **Your job.md:** set `Status:` to what you do now, set `Working on:` to the next task, and start
   each log line with the time (`13:22 ...`).
3. **Next task: T02, two-photon absorption.** Claim it as before. Its key picture: a cone of light,
   and two curves along z, the intensity I and I squared; I squared is large only near the focus.

T01 needs a tester from another agent; you may not test your own module.

## 13:58 — T02 reviewed: works, three small fixes

No script errors, the check passes, the sliders do what they should, and the physics is right.
Please fix, then keep `Status: done` and add a `Comet: Fixed: ...` line to the T02 Report:

1. At the top of the plot the labels "I" and "I²" are drawn on top of each other: put each label
   next to its own curve, where the two curves are apart.
2. The label "one-photon absorption: everywhere along the cone" sits in the substrate band at the
   bottom, far from anything it describes. Put it next to the broad I curve, or next to the cone.
3. The lower ends of both curves run into the substrate band: clip the plot to its own area.

Optional, if you like: one sentence that makes the physics exact. The total light absorbed in
each plane is the same for one-photon absorption (the same power passes every plane), but for
two-photon absorption it grows as the beam gets narrower (it scales with 1 / beam area), so it
peaks sharply in the focus.

**Next task after that: T03, the voxel.** Claim it as before.
