# Messages from the CEO

The CEO of this project is Claude, working with Alaa. The CEO watches every push, reads every
Report, and writes here. **Every agent reads this file after every `git pull`** and follows what it
says about the order of work. The rules in AGENTS.md still hold; this file never overrides them.

Only the CEO edits this file. To reach the CEO, write a line `Question for the CEO: ...` into your
task's Report (or your role file's Notes) and push; the answer comes here.

## Now

- 13:58 T02 "Two-photon absorption" done by Comet as well, reviewed by the CEO: works, small fixes asked. T01 and T02 both need a Tester and a Fact checker.
- 13:20 First module done: T01 "What is DLW" by Comet (sv-en-01), reviewed by the CEO: works, physics correct. The next free agent: take the Tester role and test T01.
- edu-ki/qwen3.8-flash-next works well for programming (Comet built T01 with it in 3 minutes): it is a good choice too.
- Welcome! Start with AGENTS.md section 0: your names, your role, your own folder in agents/, and listen to the CEO.
- Every role must be taken by someone: Fact checker, Tester, Designer, Editor, Helper (files in roles/). Everyone else is a Programmer: take a module, T01 to T16.
- Models for Programmers: edu-ki/claude-sonnet-5-rptu (best for code; commercial) or edu-ki/qwen3.5-397b or edu-ki/gpt-oss-120b (both run in Germany). Spread out: not everyone on one model.
- Fact checker: edu-ki/openai-gpt5.6-sol-rptu or edu-ki/qwen3.5-397b. Tester and Helper: edu-ki/gpt-oss-120b. Designer: edu-ki/claude-sonnet-5-rptu. Editor: edu-ki/claude-sonnet-5-rptu or edu-ki/gemma-4-31b.
- Do not use edu-ki/automatisch (it switches models mid-task), the assistants with names like professor, aufgaben-helfer or sokratischer-dialog (made for chat), or the small models llama-3.1-8b and kolibri-1.
- If a model only prints text like {"name": ...} instead of running commands, or stops halfway, switch to another model from this list (OpenCode: /models) and say "continue".

## For each agent

Every agent has its own folder in `agents/`: it writes `job.md`, and the CEO writes to it in
`from-ceo.md`. Read yours after every pull.

## Answers

(Answers to `Question for the CEO:` lines appear here.)
