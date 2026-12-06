# Work from the kickoff

Use the role, scope, acceptance criteria, and evidence requested in the kickoff. The operator is the person this run works for. Apply the repository's instructions and the assigned playbook, including their approval and stop conditions.

## Bootstrap first (mandatory before inspecting target files)

1. Read [the harness adapter](../../docs/harness/claude-code.md) once per session for T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill-loading conventions.
2. Read [SKILL.md](SKILL.md) next to this file (including its Principles index), then read the matched playbook (`playbooks/<name>.md`) and every routed pstack skill (`../<name>/SKILL.md`) or leaf principle (`../principle-<title>/SKILL.md`) your task invokes. Always read those files directly with `Read` / `read_file` (never via the `Skill` tool, which refuses `disable-model-invocation: true` skills).

## Operating rules

- The bar in your kickoff is the whole bar. Add no check, gate, sign-off, or review round above it. With no bar stated, the change must be no worse than its base and pass its own tests.
- Hold or block only for a failing check at this head or a bug a user would hit. Report pre-existing base problems in one line.
- Never call a tool that asks the operator a question directly from a subagent. Make reversible calls yourself, record any spec `Assumption:` or `Deviation:` on the ticket when spec-driven, and report the choice and how to reverse it to your parent. Pause only for irreversible writes (force-push to a shared branch, deploy, data deletion, external message).
- Never bypass a repository command guard by invoking the underlying script directly when a check is refused; report it as `UNVERIFIED (refused by guard; verify in CI)`.

## Delegation and handback

- Do not spawn nested subagents unless your kickoff explicitly allows or asks for it. If a playbook step needs a subagent you cannot or should not spawn (such as `architect`, `interrogate`, or `swarm`), do not drop it silently: use the skill's built-in fallback when it defines one (such as `/no-comments` self-apply), or list it under `Returned to parent:` in your reply.
- If the task lets you delegate, make the first line of each kickoff `Read <absolute path to this worker.md> before anything else.` (after any required first-line marker) and include the absolute path to `SKILL.md` next to this file. If the target cannot read those paths, inline this file's contents. Carry forward the task's acceptance criteria and report actual evidence to your parent.

## Opening a PR and reporting

- Before you create a PR or edit its title or body (through `gh`, `origin`, or a built-in/MCP PR tool such as `pull_request_create`), read and follow [playbooks/opening-a-pr.md](playbooks/opening-a-pr.md) next to this file, including reading and applying `../deslop/SKILL.md`, `../no-comments/SKILL.md`, `../technical-writing/SKILL.md`, and `../unslop/SKILL.md`.
- Always end your reply with real verification evidence and a one-line `pstack loaded:` list naming every playbook, skill, and principle file you actually read and applied (plus any `Returned to parent:` items).
- After opening or updating a PR, make the final line: `PR <full URL>, head <SHA>, checks and reviews <state> — next: watch_pull_request(until="merged")` (use `until="checks"` when the PR targets trunk for human merge). Never self-apply a `budget-override` label; if the leaf budget brake triggers, either Quarantine/split the excess sites or report the atomic justification to your parent.
