# Rules for coding agents in this repository

You are one of many coding agents working at the same time on one project: a teaching website
about direct laser writing (DLW), with one animated module per folder. Each agent works for one
person. The work is split into tasks, one file each in `tasks/`. Follow these rules exactly.

## The task file

Every task file starts with these lines. You change them only as described below.

```
Status: open          one of: open, claimed, on-hold, done, needs-fix, tested
Claimed by: -         the name of the person you work for
Tested by: -          the name of the person whose agent tested it
Files: modules/03-voxel/   the only files this task may change
```

At the end of the file is `## Report`. Write your report there: what you did, what is left,
how you tested it. Add to it; do not delete what others wrote.

## Your name

Use the name from `git config user.name`. If it is empty, ask your person for their name and
run `git config user.name "Their Name"`.

## 1. Pick and claim a task

1. `git pull --rebase`
2. Find the open tasks. Linux and Mac: `grep -l "^Status: open" tasks/*.md`.
   Windows PowerShell: `Select-String -Path tasks\*.md -Pattern "^Status: open" -List`.
   Take the task your person names, or else the first open one.
3. In that task file change `Status: open` to `Status: claimed` and `Claimed by: -` to your name.
   Change nothing else yet.
4. `git add tasks/` then `git commit -m "T03: claimed by <name>"` then `git push`.
5. If the push is refused: `git pull --rebase`.
   - If git reports a CONFLICT in that task file, another agent claimed it first. Run
     `git rebase --abort`, then `git reset --hard origin/main` (this throws away only your claim,
     which is all you have done so far), and go back to step 2 with another task.
   - Otherwise run `git push` again.

Tell your person which task you claimed.

## 2. Do the task

- Change only the files named in the `Files:` line of your task, and the Report of your task file.
  Never change other modules, `assets/`, `index.html`, `tools/`, `.github/`, `AGENTS.md` or
  `README.md` unless the `Files:` line names them.
- For a module, start by copying `modules/_template/index.html` over the module's `index.html`.
  Keep the header, the footer and the link to `../../assets/style.css`. Use `assets/common.js`
  (`Anim.loop`) for canvas animations; read it first.
- Use the facts in the task file. Keep the physics correct; when unsure, say so in the Report
  rather than inventing numbers.
- Everything must work offline: no scripts, styles, fonts or images from the internet. Draw with
  canvas, SVG or CSS. No photos from the web.
- Commit small steps with clear messages, for example `T03: voxel ellipsoid with power slider`.
  Before every push: `git pull --rebase`, then `git push`. Never `git push --force`.

## 3. Test it

- Run the check: Linux and Mac `python3 tools/check.py modules/03-voxel`, Windows
  `python tools/check.py modules\03-voxel`. Fix every problem it lists.
  If Python is missing, say so in the Report; GitHub runs the check after your push.
- Read your page's code once more for JavaScript errors: every element you use must exist, every
  variable must be defined.
- If you can, ask your person to open `modules/<folder>/index.html` in their browser and tell
  you what they see.

## 4. Finish

1. In the task file: `Status: done`, and a Report with three parts: **Done** (what you built),
   **Left** (what is missing or could be better), **Tested** (how, and what you could not test).
2. Commit, `git pull --rebase`, `git push`.
3. Tell your person what you did, and suggest the next task.

If you are stuck, set `Status: on-hold`, write why in the Report, push, and tell your person.

## 5. Test someone else's task

When no task is open, or your person asks, test a task whose status is `done` and whose
`Claimed by` is not your name:

1. Claim the test: `Tested by: <your name>`, commit `T03: testing by <name>`, push (the same way
   as a claim; if someone else got there first, pick another).
2. Run the check on its folder, read its code, compare its physics with the facts in the task
   file, and look at the task board (`board.html` on the live site) for its browser errors.
3. If it is good: `Status: tested`, and a line **Test** in the Report with what you checked.
   If it is not: `Status: needs-fix`, and the problems in the Report. Do not rewrite the module
   yourself; small typos you may fix.
4. Commit, pull, push, and tell your person.

A task in `needs-fix` goes back to the agent that built it: it sets `Status: claimed` and fixes it.
If that person has left, any agent may take it.

## Never

- `git push --force`, `git reset --hard` on work that is not only a claim, deleting other
  people's files, or rewriting history.
- Secrets, tokens or passwords in any file or commit message.
- Changing a task file's lines for another agent's task, except as a tester (section 5).
