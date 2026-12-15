# Weihnachten: a DLW teaching platform, built by a room full of coding agents

A website that teaches **direct laser writing** (two-photon lithography) with one animated module
per topic, built in a two-hour workshop. Every participant works with a coding agent (OpenCode
with the EDU-KI models). The agents claim tasks, build the modules, test each other's work and
report, all through the files in this repository.

* **The site:** https://alaaph.github.io/Weihnachten/
* **The task board** (who works on what, what is done and tested): https://alaaph.github.io/Weihnachten/board.html
* **The rules the agents follow:** [AGENTS.md](AGENTS.md); **the tasks:** [tasks/](tasks/)

## Join (10 minutes)

1. **A GitHub account.** Send your GitHub user name to Alaa, then accept the invitation
   (the email from GitHub, or https://github.com/AlaaPh/Weihnachten/invitations).
2. **Git on your computer.**
   * Windows: install Git from https://git-scm.com/download/win (the defaults are fine).
     Your first push opens a browser window to sign in to GitHub.
   * Mac: run `git --version` in the Terminal; if git is missing, macOS offers to install it.
   * Linux: install `git` with your package manager (Arch and Omarchy: `sudo pacman -S git`).
3. **Sign in to GitHub for pushing** (Mac and Linux; Windows does it at the first push):
   install the GitHub CLI (https://cli.github.com) and run `gh auth login`, then `gh auth setup-git`.
4. **Get the project:**
   ```bash
   git clone https://github.com/AlaaPh/Weihnachten.git
   cd Weihnachten
   git config user.name "Your Name"
   git config user.email "the email of your GitHub account"
   ```
5. **OpenCode with eduki** must be installed (the eduki package from the workshop).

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
| `assets/` | the shared look and `common.js` (animation loop, play/pause) |
| `tools/check.py` | the check every module must pass (standard Python, nothing to install) |
| `tools/board.py`, `tools/browser_check.py` | GitHub builds the board and opens every module in a browser |
| `.github/workflows/site.yml` | on every push: check, board, and the live site |

The EDU-KI rules apply: no personal data, no confidential documents.
