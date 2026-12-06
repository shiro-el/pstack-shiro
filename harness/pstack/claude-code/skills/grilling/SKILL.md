---
name: grilling
description: Interview the user a round of questions at a time until every decision in a plan, design, or idea is settled. Use when the user says grill me, 인터뷰, or 구체화, or wants a plan stress-tested before work starts.
---

# Grilling

Read [the harness adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It defines T3 Code (Claude Code, Codex, Antigravity) tool, model, and skill conventions.

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Before drilling into a proposed implementation, check whether the request already baked in a solution. If it did, open round 1 by separating the underlying outcome from the proposed implementation and naming the hidden assumptions. Put the root direction up as Q1 with structurally distinct options: the cleanest direct path, an upstream change that removes the condition creating the problem, and a non-obvious alternative grounded in the codebase. State the sharpest risk of each and recommend one. Run any fast local check that settles a factual premise before asking. Skip this when a spec, a ticket, or an explicit user constraint already settled the root direction.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the user's answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), look it up yourself when a few reads settle it, and dispatch a sub-agent when it needs a wider exploration; don't ask the user for anything you could look up yourself. Don't block on it: a running exploration is an unsettled prerequisite, so only the questions downstream of it wait for the sub-agent to report; ask the rest of the frontier now. The _decisions_ are the user's: put each to them and wait.

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Do not act on it until the user confirms you have reached a shared understanding. When the shared understanding spans more than one PR, offer a 1-Page Design Contract or Multi-phase plan under `/poteto-mode` next.

Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT).
