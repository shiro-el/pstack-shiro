---
name: no-comments
description: "Spawn Comment Sicko, fix accepted findings, and offer encodings for claimed constraints."
disable-model-invocation: true
---

# No comments

Read [the harness adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It defines T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill conventions.

Spawn Comment Sicko. Act on accepted findings.

Defer to Comment Sicko's fresh perspective.

## Scope

Use the caller's files or diff. Otherwise use the current diff against the base branch, default `main`, including the working tree.

## Steps

1. Spawn a Comment Sicko subagent (`delegate_task` with `role: "review"` and the absolute path to [comment-sicko.md](../../agents/comment-sicko.md), or Claude `Agent` with `subagent_type: "pstack:comment-sicko"` and `run_in_background: false`). Pass the scope and pick the reasoning level per the Subagents section of the **poteto-mode** skill. Do not restate its rules. If you are a subagent forbidden to spawn nested subagents, or the harness cannot spawn `comment-sicko`, do not skip this pass or mark it done without review: read [comment-sicko.md](../../agents/comment-sicko.md) directly, apply every Comment Sicko criterion to the same scope yourself, and record `comment-sicko: not spawned (<reason>), self-applied` in your report.
2. Inspect either the spawned report and diff or your self-applied findings. Reject application-code edits, scope escapes, exception-protected deletions, misstated `MUST KILL` reasons, and flags that treat kept intentional code as guilty. Reshape flags on our-code surprises stay actionable. Do not restore those comments. A keep survives only with proof it is about something we cannot change. Audit missed scoped lint and TypeScript suppressions. Correctness or safety suppressions stay actionable `MUST KILL`s. Restore deletions only with exact exceptions and scoped proof. Before accepting thin `IMPORTANT` or `do not remove` kills or keeps, trace their symbol or run `/why` on it. If a kill is ambiguous, do not restore. If a keep is refuted or still ambiguous, delete it. Revert and rerun one rejected report with the failure named. Reject a second, report it open, and fail `/no-comments`.
3. Fix trivial accepted flags directly by deleting a dead path, dropping a parameter, or using the real API. If any fix needs a shape, run `/architect` once for the accepted set and surrounding code. Stop at the sketch. Architect shapes. Step 4 implements.
4. Implement the smallest root-cause fix in scope. Remove every named workaround. If the root cause is out of scope, land the smallest in-scope fix and report the rest open. The **principle-fix-root-causes** and **principle-redesign-from-first-principles** skills guide intent only. Neither authorizes widening the fence nor fixing instances outside it. Never bolt on symptom guards.
5. Constraint comments say `do not remove`, `do not change wording`, or `talk to X before changing`. Leave keeps about things we cannot change. Offer the cheapest in-scope type, runtime, test, or CI lint. Wait for interactive approval. Unattended and eval require caller pre-approval. If approved, encode then delete. Otherwise delete, report the constraint open, and sketch out-of-scope work.
6. Report the Comment Sicko status (spawned or `comment-sicko: not spawned (<reason>), self-applied`), deletion count, restored comments, reruns, architect sketch, fixes, encoding offers, encodings, unenforced constraints, and other open work.
