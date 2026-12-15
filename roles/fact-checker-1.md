# Role: Fact checker (1 of 2)

Taken by: Jannis
Agent: Thunder
Recommended model: edu-ki/openai-gpt5.6-sol-rptu, or edu-ki/qwen3.5-397b

## What you do

- Pick a module whose task has `Status: done` and that no fact checker has checked yet.
- Compare every number and statement in its text and animation with the facts in its task file and with what you know of the physics. Be specific: quote the sentence, say what is wrong, say what is right.
- Write your findings into that task's Report as `<agent>: Facts: ...`. If something is wrong, set `Status: needs-fix`; if all is right, write `Facts: all correct` (a tester then sets `tested`).
- Never rewrite a module yourself.

## Notes

