---
name: to-tickets
description: "Break a plan, spec, or the current conversation into tracer-bullet tickets, each declaring its blocking edges, published as GitHub issues or as one file per ticket under .scratch/. The result is a queue Autopilot can run. Use for /to-tickets or 'split this into tickets'."
disable-model-invocation: true
---

# To Tickets

Read [the harness adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It defines T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill conventions.

Break a plan, spec, or conversation into a set of **tickets**: tracer-bullet vertical slices, each declaring the tickets that **block** it. The published tickets are the queue that `/poteto-mode` Autopilot runs.

## Process

### 1. Gather context

Work from whatever is already in the conversation context. If the user passes a reference (a spec path, an issue number or URL) as an argument, fetch it and read its full body and comments.

Find the tracker, GitHub issues or local files, per [TRACKERS.md](TRACKERS.md).

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code. Ticket titles and descriptions use the vocabulary of the repo's `GLOSSARY.md` and respect its recorded decisions, when it has them.

Look for opportunities to prefactor the code to make the implementation easier. "Make the change easy, then make the easy change."

### 3. Draft vertical slices

Break the work into **tracer bullet** tickets.

<vertical-slice-rules>

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, UI, verification): vertical, NOT a horizontal slice of one layer
- A completed slice is demoable or verifiable on its own
- Each slice is sized to fit in a single fresh context window
- Any prefactoring should be done first. That includes shared test helpers and fixtures that several tickets would extend. One prefactor ticket extends them, and it blocks those tickets, so parallel owners do not each edit the same helper
- Each acceptance criterion names its evidence: a test for behavior, a screenshot for how UI looks, or a live run when no test can reach it. Never a committed pixel test for a UI tweak

</vertical-slice-rules>

Give each ticket its **blocking edges**: the other tickets that must complete before it can start. A ticket with no blockers can start immediately.

**Wide refactors are the exception to vertical slicing.** A **wide refactor** is one mechanical change (rename a column, retype a shared symbol) whose **blast radius** fans across the whole codebase, so a single edit breaks thousands of call sites at once and no vertical slice can land green. Don't force it into a tracer bullet; sequence it as **expand–contract**. First expand: add the new form beside the old so nothing breaks. Then migrate the call sites over in batches sized by blast radius (per package, per directory), each batch its own ticket blocked by the expand, keeping CI green batch to batch because the old form still exists. Finally contract: delete the old form once no caller remains, in a ticket blocked by every migrate batch. When even the batches can't stay green alone, keep the sequence but let them share an integration branch that all block a final integrate-and-verify ticket; green is promised only there. When parallel batches would all mutate one shared generated ledger (such as a suppression or baseline file), let each batch edit only source files and regenerate the shared file once in a final ticket blocked by every batch.

### 4. Quiz the user

Present the proposed breakdown as a numbered list. For each ticket, show:

- **Title**: short descriptive name
- **Blocked by**: which other tickets (if any) must complete first
- **What it delivers**: the end-to-end behaviour this ticket makes work

Ask the user:

- Does the granularity feel right? (too coarse / too fine)
- Are the blocking edges correct: does each ticket only depend on tickets that genuinely gate it?
- Should any tickets be merged or split further?

Iterate until the user approves the breakdown.

### 5. Publish the tickets

Publish the approved tickets in dependency order (blockers first), so every blocking edge can name a ticket that already exists. The tickets are the same either way; only where they live changes:

- **Local files** → the local template below, one file per ticket.
- **GitHub issues** → one issue per ticket with the issue template below. When the source was an existing issue, make each ticket its sub-issue and put its number under "Parent".

[TRACKERS.md](TRACKERS.md) has the paths, commands, blocking edges, and status values for each.

Do NOT close or modify any parent issue.

<local-ticket-template>

# <NN>: <Ticket title>

**What to build:** the end-to-end behaviour this ticket makes work, from the user's perspective, not a layer-by-layer implementation list.

**Blocked by:** the numbers/titles of the tickets that gate this one, or "None (can start immediately)".

**Status:** ready-for-agent

- [ ] Acceptance criterion 1 (evidence: test, screenshot, or live run)
- [ ] Acceptance criterion 2 (evidence: ...)

</local-ticket-template>

<issue-template>

## Parent

The parent issue as `#N` (if the source was an existing issue, otherwise omit this section).

## What to build

The end-to-end behaviour this ticket makes work, from the user's perspective, not layer-by-layer implementation.

## Acceptance criteria

- [ ] Criterion 1 (evidence: test, screenshot, or live run)
- [ ] Criterion 2 (evidence: ...)

## Blocked by

- `#N` for each blocking ticket, or "None (can start immediately)".

</issue-template>

In either form, avoid specific file paths or code snippets: they go stale fast. Exception: if a prototype produced a snippet that encodes a decision more precisely than prose can (state machine, reducer, schema, type shape), inline it and note briefly that it came from a prototype. Trim to the decision-rich parts, not a working demo, just the important bits.

### 6. Hand off the queue

End with the queue and the command that runs it: `/poteto-mode autopilot-stack <the .scratch/<feature-slug>/issues/ folder, or the #N list>`, or `full autopilot` in place of `autopilot-stack` when the run may merge. The **frontier** is every ticket whose blockers are all done.

Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).
