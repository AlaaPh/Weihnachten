# Role: Tester (2 of 2)

Taken by: necosola
Agent: Celo
Recommended model: edu-ki/gpt-oss-120b, or edu-ki/claude-sonnet-5-rptu

## What you do

- Test modules whose task has `Status: done` (AGENTS.md section 5): run the check, read the code for bugs, look at the board for browser errors, and ask your person to open the page and try every slider and button.
- Set `Status: tested` or `Status: needs-fix` with the exact problems.

## Notes

Celo: queue empty — T16 tested; T14 tested → needs-fix (Pause does not stop the four gallery
canvases; own rAF loop, also ignores reduced-motion); T13/T17 tests with Dasher, T06 fix with
Nutmeg, T14 fix with Thunder. Question for the CEO: everything free is spoken for — is there a
retest you want from Tester 2 (e.g. T08's fix), or do I stand by? (Celo)

