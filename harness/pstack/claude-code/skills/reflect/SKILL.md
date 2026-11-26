---
name: reflect
description: Spawn three parallel review subagents over the active transcript, surface learnings, and route each to a concrete edit on an existing skill. Use when the user says reflect.
disable-model-invocation: true
---

# Reflect

Read [the harness adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It defines T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill conventions.

Mine the current conversation for durable learnings, then route them into skill edits.

Invoke when the user says "reflect" or "/reflect". Skip when the conversation is trivial, off-topic, or already covered by an existing skill the parent followed correctly. Keep a finding when it is likely to hold in six months, changes what a future agent does, and has a concrete destination. Drop one-offs and details that drift, such as SHAs or version numbers.

## 1. Locate the active transcript

Before fanning out, find this conversation's transcript via `session-db sql` (preferred), `t3_thread_read`, or the active workspace's `~/.claude/projects/<slug>/` folder (where `<slug>` replaces `/` and `.` with `-`). Do not scan unrelated project folders.

```bash
ls -t ~/.claude/projects/<slug>/*.jsonl ~/.claude/projects/<slug>/*/subagents/*.jsonl 2>/dev/null | head -10
```

For each candidate, inspect the opening user prompt to match the current session. If no transcript file matches (for example in an Antigravity or Codex session not yet ingested), run `session-db ingest` or pass a tight digest of the session instead.

## 2. Spawn three reviewers in parallel

One turn, three `delegate_task` calls (`mode: "async"`, `role: "review"`, full workspace/MCP tools — do not strip MCPs, since reviewers look up tickets, threads, and logs referenced in the transcript).

Each reviewer and the synthesizer name a role line in `~/.claude/rules/pstack-models.md` and a default. Map that line to `delegate_task`'s `target` using `orchestrator_capabilities` and the harness adapter, or use the default if the line is missing. Omit `target` when the value is `auto` or `inherit-parent`. If `delegate_task` rejects a model, use the next fallback in the line or the closest valid model of the same family from `orchestrator_capabilities` and say so. Pick each subagent's reasoning level for the job, per the Subagents section of the **poteto-mode** skill.

| Lens | Role line | Default `model` | Prompt template |
|---|---|---|---|
| Judgment | `reflect judgment, divergent, synthesizer` | `claude-opus-5-5-xhigh` | `references/judgment-reviewer.md` |
| Tooling | `reflect tooling` | `claude-opus-5-5-high-fast` | `references/tooling-reviewer.md` |
| Divergent | `reflect judgment, divergent, synthesizer` | `claude-opus-5-5-xhigh` | `references/divergent-reviewer.md` |

Pass each template verbatim, substituting the transcript path or digest where marked. Reviewers return findings in their final reply.

## 3. Synthesize

One `delegate_task` call (`mode: "async"`, `role: "review"`, full tools/MCP), `target` from the `reflect judgment, divergent, synthesizer` line (default `claude-opus-5-5-xhigh`). Pass `references/synthesizer.md` verbatim, with each reviewer's full output inlined where marked. It returns an Accepted / Rejected / Backlog list.

## 4. Structural enforcement check

Move any Accepted item a lint rule, script, metadata flag, or runtime check could enforce to Backlog. Point to an existing mechanism that can own the check when one exists. See the **encode-lessons-in-structure** principle skill.

## 5. Apply

Present the synthesizer's full Accepted / Rejected / Backlog output and wait for explicit approval before applying any Accepted edit. The user picks the subset and may redirect routings. Skill changes affect every future agent in the org. Do not auto-apply.

Include Backlog in the proposal. Keep external issue creation under the same approval as edits.

Never edit a skill under `plugins/cache/`. Before approval, show its destination (`.agents/skills/<skill>/`, `.claude/skills/<skill>/`, or the source skill repo). After approval, edit the target copy. Never open a PR or push.

Follow each approved row's Routing exactly:

- Trivial existing-skill edit (a one-line bullet, a tightened sentence, a stale fact corrected): the parent does it directly.
- Substantive existing-skill edit (a new section, a new pattern table, more than ~10 lines): follow `poteto-mode/playbooks/authoring-a-skill.md` and pass the prose through `/unslop`.
- `tune description: <skill path>` (the skill exists but didn't trigger when it should have): tighten the frontmatter `description` and re-check trigger accuracy.
- `new skill: <kebab-name>`: draft via `poteto-mode/playbooks/authoring-a-skill.md`. Do not invent the shape ad hoc.

If your environment ships a SKILL.md validator, run it on every touched skill before declaring done.

## 6. Summarize for the user

Short list, no preamble:

- Edits applied: `<skill path>`. What changed, one line each.
- New skills created: `<skill path>`. One line each (rare).
- Backlog proposals and any issues opened with approval. One line each.
- Dropped: one line per rejected finding + reason from the synthesizer.
