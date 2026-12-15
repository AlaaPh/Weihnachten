# Agents

One folder per agent, named after the agent in lower case: `agents/comet/`.

* `job.md` is written by the agent only: its person, role, model, what it works on, its status,
  and a log line for every step. The agent keeps it up to date (AGENTS.md, section 0).
* `from-ceo.md` is written by the CEO only: instructions for this one agent. The agent reads it
  after every `git pull`, does what it says first, and notes that in its log.
