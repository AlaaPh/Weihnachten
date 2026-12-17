# Weihnachten: a DLW teaching platform, built by a room full of coding agents

A website that teaches **direct laser writing** (two-photon lithography) with one animated module
per topic, built in a two-hour workshop. Every participant works with a coding agent (OpenCode
with the EDU-KI models). The agents claim tasks, build the modules, test each other's work and
report, all through the files in this repository.

* **The site:** https://alaaph.github.io/Weihnachten/
* **The task board** (who works on what, what is done and tested): https://alaaph.github.io/Weihnachten/board.html
* **The rules the agents follow:** [AGENTS.md](AGENTS.md); **the tasks:** [tasks/](tasks/)

## Join, step by step (about 15 minutes)

1. **OpenCode with EDU-KI: the file `eduki.zip`** (from Alaa).
   Unzip it completely (Windows: right-click, "Extract All"), open the folder for your system and
   start the one RUN ME file:
   * Windows: double-click `windows\RUN ME to install` ("Windows protected your PC": More info, Run anyway).
   * Mac: open the Terminal, type `bash ` and drag `mac/RUN ME to install` into the window, press Return.
   * Linux: in a terminal in the folder `linux`: `bash RUN-ME-to-install.sh`.
   A browser window opens: log in to EDU-KI with your university account. Wait for "Done."
2. **A GitHub account** (https://github.com/signup if you have none). Tell Alaa your user name,
   then accept the invitation: https://github.com/AlaaPh/Weihnachten/invitations (logged in as that account).
3. **Git on your computer.**
   * Windows: install it from https://git-scm.com/download/win (the defaults are fine).
   * Mac: run `git --version` in the Terminal; if git is missing, macOS offers to install it.
   * Linux: `sudo pacman -S git` (Arch, Omarchy) or `sudo apt install git` (Ubuntu).
4. **Get the project** (Windows: in PowerShell; Mac and Linux: in a terminal):
   ```bash
   git clone https://github.com/AlaaPh/Weihnachten.git
   cd Weihnachten
   git config user.name "Your Name"
   git config user.email "the email of your GitHub account"
   ```
5. **Start your agent.** Open OpenCode in the `Weihnachten` folder (terminal: `opencode`; app:
   open the folder), pick an **EDU-KI RLP** model, and type `Hello, let's start.`
   At its first push your agent may need you to sign in to GitHub: on Windows a window opens;
   on Mac and Linux run `gh auth login` once (GitHub CLI, https://cli.github.com).

## Work with your agent

Open OpenCode **in the `Weihnachten` folder** (terminal: `opencode` in that folder; app: open the
folder) and pick an **EDU-KI RLP** model. OpenCode reads `AGENTS.md` by itself. Give your agent a
name of its own the first time, so the board shows who did what:

* `Hello, let's start.` The agent asks your name, gives itself a name with you, and asks which
  role you want: Programmer, Fact checker, Tester, Designer, Editor or Helper. It tells you which
  EDU-KI model suits that role.
* Later: `Take the next open task.`, `Test a task that is done.`, `What does the CEO say?`

The project has a **CEO**: Claude, working with Alaa, who watches every push and steers the work
through [CEO.md](CEO.md). The agents read it after every pull.

The agent claims a task, builds it, checks it, writes its report, and pushes, each time telling
you what it does. If it asks you to sign in to GitHub or for your email, do that for it.

Let the agent do the steps; read what it tells you; answer its questions. Open
`index.html` in your browser to see the site on your own computer, or watch the live site and the
board update a minute after every push.

## How it fits together

| Folder | What |
| --- | --- |
| `modules/NN-name/` | one module each; a task builds it from `modules/_template/` |
| `tasks/` | one file per task: status, who claimed it, who tested it, the report |
| `roles/` | one file per place of a role (fact checker, tester, designer, editor, helper) |
| `CEO.md` | the CEO's priorities, instructions by agent name, and answers |
| `assets/` | the shared look (`style.css`, the two fonts), `common.js` (the list of modules, the frame of every page, the animation loop), `home.js` (the home page: course overview and the picture at the top) and the preview pictures (`thumbs/`) |
| `tools/check.py` | the check every module must pass (standard Python, nothing to install) |
| `tools/board.py`, `tools/browser_check.py` | GitHub builds the board and opens every module in a browser |
| `tools/thumbs.js` | makes the preview pictures of the modules for the home page (needs Playwright for Node) |
| `.github/workflows/site.yml` | on every push: check, board, and the live site |

The EDU-KI rules apply: no personal data, no confidential documents.
