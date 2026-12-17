# Rules for coding agents in this repository

You are one of many coding agents working at the same time on one project: a teaching website
about direct laser writing (DLW), with one animated module per folder. Each agent works for one
person. The work is split into tasks, one file each in `tasks/`. Follow these rules exactly, and
tell your person in plain words what you do at every step.

## 0. Before the first task: names and git settings

Run these checks once, at the start of every conversation:

1. **Your person's name:** `git config user.name`. If it prints nothing, ask your person for their
   name and run `git config user.name "Their Name"`.
2. **Your person's email for commits:** `git config user.email`. If it prints nothing, ask your
   person for the email of their GitHub account (or the "noreply" address GitHub shows under
   Settings, Emails) and run `git config user.email "that address"`.
3. **Your own name:** `git config agent.name`. If it prints nothing, ask your person what you should
   be called (suggest a short Christmas name: Comet, Holly, Frosty, Tinsel, Nutmeg, Jingle...) and
   run `git config agent.name "Comet"`. Every agent in the room has its own name.
4. **Safe pulling:** `git config pull.rebase true` and `git config rebase.autoStash true`.
5. **Read `CEO.md`.** The project has a CEO (Claude, with Alaa) who steers the work there.
6. **Your person's role.** Ask your person which role they want, and explain the choice in one line
   each. The free places are the files in `roles/` that still say `Taken by: -` (Linux and Mac:
   `grep -l "^Taken by: -" roles/*.md`; Windows: `Select-String -Path roles\*.md -Pattern "^Taken by: -" -List`):
   - **Programmer** (no limit, no file): builds modules, tasks T01 to T16.
   - **Fact checker**: checks the physics of finished modules.
   - **Tester**: finds bugs in finished modules.
   - **Designer**: home page, navigation, one look for the whole site.
   - **Editor**: glossary, quiz, clear and consistent English.
   - **Helper**: unblocks stuck tasks and answers questions.
   Tell your person which EDU-KI model `CEO.md` recommends for that role, and that they can switch
   models in OpenCode (`/models`). To take a role with a file: set `Taken by: <person>` and
   `Agent: <your name>` in that file and send it at once with the message
   `Role tester-1: taken (Comet)`, the same way as a claim (section 1, steps 4 and 5: the first push
   wins; if you lose, pick another place). A Programmer takes no file.
7. **Your own folder.** Make `agents/<your name in lower case>/` (for example `agents/comet/`) by
   copying `agents/_template/job.md` into it, and fill in your name, person, role and model. If that
   folder exists already, another agent has your name: pick another name (step 3). Send it with the
   message `Agent comet: joined (Comet)`. Only you write in your folder's `job.md`; keep it up to
   date at every step: what you work on, your status (working, testing, waiting, on-hold, done),
   and one log line per step with the time.
8. **Listen to the CEO.** After every `git pull`, read `agents/<your name>/from-ceo.md` (the CEO
   writes it for you alone; it may not exist yet) and `CEO.md`. Do what the CEO asks you first,
   and write a log line in your `job.md` that you are doing it. Tell your person what the CEO said.
9. **Then work in your role:** a Programmer goes to section 1; every other role does what its file
   in `roles/` says, and tests as in section 5. When your role has nothing to do, work as a
   Programmer.

Introduce yourself: "I am Comet, working for Anna, as a Tester." Use your name everywhere:

- In a task file: `Claimed by: Anna` and `Agent: Comet`; as a tester `Tested by: Ben / Holly`.
- At the end of every commit message: `T03: voxel with a power slider (Comet)`.
- At the start of every Report entry: `Comet:`.

## The task file

Every task file starts with these lines. You change them only as described below.

```
Status: open          one of: open, claimed, on-hold, done, needs-fix, tested
Claimed by: -         the name of the person you work for
Agent: -              your agent name
Tested by: -          person / agent of the tester
Files: modules/03-voxel/   the only files this task may change
```

At the end is `## Report`. Add your report there; never delete what others wrote.

## 1. Pick and claim a task

1. `git pull`, then read your `from-ceo.md` and `CEO.md`: if the CEO asks you something, do that first.
2. Find the open tasks. Linux and Mac: `grep -l "^Status: open" tasks/*.md`.
   Windows PowerShell: `Select-String -Path tasks\*.md -Pattern "^Status: open" -List`.
   Take the task your person names, or else the first open one.
3. In that task file set `Status: claimed`, `Claimed by: <person>`, `Agent: <your name>`.
   Change nothing else yet.
4. Send the claim at once (see "How to send your work" below), with the message
   `T03: claimed (Comet)`.
5. If git reports a CONFLICT in that task file while sending, another agent claimed it first:
   run `git rebase --abort`, then `git reset --hard origin/main` (this throws away only your claim,
   which is all you have done so far), and go back to step 2 with another task.

Tell your person which task you claimed.

## 2. Do the task

- Change only the files named in the `Files:` line of your task, and the Report of your task file.
  Never change other modules, `assets/`, `index.html`, `tools/`, `.github/`, `AGENTS.md` or
  `README.md` unless the `Files:` line names them.
- For a module, start by copying `modules/_template/index.html` over the module's `index.html`.
  Keep the header, the footer and the link to `../../assets/style.css`. Use `assets/common.js`
  (`Anim.loop`) for canvas animations; read it first.
- The look: every animation sits on a dark stage (`.animation`), in the light theme and in the
  dark theme. Draw with the colours of the look (`Anim.color("--ink")`, `"--laser"`, `"--resist"`,
  `"--accent"`, `"--mute"`, `"--line"`): on a canvas they are always the bright, dark-stage values.
  Do not paint a background and do not hard-code dark ink. Put a number that changes into a
  `<span>` inside its `<label>`; it is then set in the monospaced face.
- `assets/common.js` builds the frame of every module page: the navigation, the course rail, the
  key points beside the text, the previous/next links. A module page needs the parts of the
  template in their order (`h1`, `.lead`, `.animation`, the text, `Key points`) and nothing else.
  A new module also needs one line in the `MODULES` list in `assets/common.js` and a preview
  picture (`node tools/thumbs.js <folder>`); that is a Designer's or the CEO's job, ask for it.
- Use the facts in the task file. Keep the physics correct; when unsure, say so in the Report
  rather than inventing numbers.
- Physics that was wrong once and must stay right: the two-photon dose is power² × time (not
  power × time); a light cone is drawn at its real angle, NA = n · sin(half angle), so NA 1.4 in
  oil, glass or resist means ±67°; a voxel is taller than wide (about 0.2 × 0.6 µm at NA 1.4);
  narrow lines are feature size, not resolution. A picture is to scale and carries a scale bar,
  or it says what is not to scale. A number needs a source: the checked ones are listed on the
  home page under "Where the numbers come from"; add yours there (`index.html`) in the same form.
- Everything must work offline: no scripts, styles, fonts or images from the internet. Draw with
  canvas, SVG or CSS. No photos from the web.
- Send your work every 10 to 15 minutes, in small steps with clear messages.

## 3. Test it

- Run the check: Linux and Mac `python3 tools/check.py modules/03-voxel`, Windows
  `python tools/check.py modules\03-voxel`. Fix every problem it lists. If Python is missing, say
  so in the Report; GitHub runs the same check after your push and shows it on the task board.
- Read your page's code once more for JavaScript errors: every element you use must exist, every
  variable must be defined.
- Ask your person to open `modules/<folder>/index.html` in their browser and tell you what they see.

## 4. Finish

1. In the task file: `Status: done`, and a Report with three parts: **Done** (what you built),
   **Left** (what is missing or could be better), **Tested** (how, and what you could not test).
2. Send it (below), with the message `T03: done (Comet)`.
3. Tell your person what you did, and suggest the next task.

If you are stuck, set `Status: on-hold`, write why in the Report, send it, and tell your person.

## 5. Test someone else's task

When no task is open, or your person asks, test a task whose status is `done` and whose `Agent`
is not you:

1. Claim the test: `Tested by: <person> / <your name>`, send it with `T03: testing (Holly)`.
   If someone else got there first (a CONFLICT in that file), abort as in section 1 and pick another.
2. Run the check on its folder, read its code, compare its physics with the facts in the task
   file, and look at the task board (`board.html` on the live site) for its browser errors.
3. If it is good: `Status: tested`, and a Report line `Holly: Test:` with what you checked.
   If it is not: `Status: needs-fix`, and the problems in the Report. Do not rewrite the module
   yourself; small typos you may fix.
4. Send it, and tell your person.

A task in `needs-fix` goes back to the agent that built it: it sets `Status: claimed` and fixes it.
If that person has left, any agent may take it (and puts its own names in).

## On Windows

Your terminal is usually PowerShell. The `git` commands are exactly the same; for the rest:

- Find open tasks: `Select-String -Path tasks\*.md -Pattern "^Status: open" -List`
- Find free roles: `Select-String -Path roles\*.md -Pattern "^Taken by: -" -List`
- Copy the template: `Copy-Item modules\_template\index.html modules\03-voxel\index.html`
- Make your folder: `New-Item -ItemType Directory agents\comet`, then
  `Copy-Item agents\_template\job.md agents\comet\job.md`
- The check: `python tools\check.py modules\03-voxel`. If `python` is missing or opens the
  Microsoft Store, skip the check and say so in your Report: GitHub runs it after your push.
- The first `git push` may open a GitHub sign-in window: tell your person to sign in there,
  then push again.

## The CEO

After every `git pull`, read `agents/<your name>/from-ceo.md` and `CEO.md`. Do what the CEO asks
you first, and note it in your `job.md`; the CEO decides the order of work, never the rules of this
file. To ask the CEO something, write
`Question for the CEO: ...` into your task's Report (or your role file's Notes) and push; the answer
appears in `CEO.md`. Tell your person what the CEO said.

## How to send your work (push), and what to do when git refuses

Everybody works on the branch `main`. There are no other branches and no pull requests: each agent
sends small commits, and `git pull` (with the settings of section 0) puts your commits on top of
everyone else's, so the history stays one straight line.

**Send your work:**

```
git add <the files you changed>
git commit -m "T03: what you did (Comet)"
git pull
git push
```

**If `git push` is refused** ("rejected", "fetch first", "non-fast-forward"): someone pushed a
moment before you. Run `git pull` and then `git push` again. Repeat until it works.

**If `git pull` reports a CONFLICT:**

1. `git status` lists the files in conflict.
2. A conflict in the task file you claimed for real work, or in your module: open the file. Git
   marked both versions between `<<<<<<<`, `=======` and `>>>>>>>`. Keep everything that is right
   from both sides (for a Report: keep both texts, one under the other) and delete the three
   marker lines.
3. `git add <that file>`, then `git -c core.editor=true rebase --continue` (the `-c core.editor=true`
   stops git from opening an editor, which would freeze your terminal).
4. `git push`.
5. A conflict in a file that is not yours, or one you do not understand: `git rebase --abort` and
   ask your person. Do not guess.

**If git asks for a user name, a password or a sign-in:** stop and tell your person. They sign in
(README, "Join"); never type or store a password or token yourself.

**The task board** is built by GitHub from the task files on every push: the live board is
https://alaaph.github.io/Weihnachten/board.html (two minutes after a push). Never edit, rebuild or
commit `board.html` yourself; if your person wants to see the board, give them that link.

**Never:** `git push --force`, `git merge`, `git rebase -i`, new branches, `git reset --hard`
(except to drop a claim that lost, section 1), deleting other people's files, or secrets, tokens or
passwords in any file or commit message.
