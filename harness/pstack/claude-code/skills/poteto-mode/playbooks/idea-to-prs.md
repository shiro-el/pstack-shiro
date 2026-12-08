### Idea to PRs

**You own the path from an unsettled idea to verified PRs. You settle intent with the operator, lock a 1-Page Design Contract, and do not build until the contract is signed off.**

Each stage ends on a state the next stage starts from. When a stage ends, name the state it reached, offer the next stage as a plain yes/no question, and stop. Keep going without stopping when the operator authorized Batch-Autonomy or said to run to the end.

You run every stage's skill yourself by reading its `SKILL.md` directly. The operator never types a skill command.

1. Pick the path from the input and the repo, and say which in one line.
   - **Existing codebase.** An idea bigger than one PR, in a repo with running code and tests. Existing code gives trunk behavior to compare against and an app to drive, which verification needs.
   - **From scratch.** An idea in an empty repo or a greenfield surface with no running app yet.
   - **Issues with open decisions.** Existing issues, each about one PR in size, where some still hold an open product decision or have no "Blocked by" edges yet.
   - **Resume.** The input is an artifact an earlier stage left (a Design Contract, a plan file, or a queue of issues). Start at the stage after it.
2. Run the path's stages below in order.

#### Existing codebase

1. The **grilling** skill ([`../../grilling/SKILL.md`](../../grilling/SKILL.md)) settles the intent until every decision is the operator's. Pair with **domain-modeling** ([`../../domain-modeling/SKILL.md`](../../domain-modeling/SKILL.md)) when terms are fuzzy or hard-to-reverse decisions need recording, and **research** ([`../../research/SKILL.md`](../../research/SKILL.md)) for external facts. State: every decision settled.
2. A grilling question that only a run can answer, such as a state model, a layout, or a timing, goes to the Prototype playbook (`playbooks/prototype.md`). Its answer returns to the grilling.
3. **1-Page Design Contract & Vibe-Code Quarantine (mandatory before cutting code):** In one concise round, write the contract to the agent store (`<store>/contract.md`) and get operator sign-off on four concrete artifacts:
   - **Core types & state transitions (`<= 60` lines):** actual target type shapes, allowed state-transition table, and key invariants/failure modes (never prose alone).
   - **Negative Spec (Non-Goals & forbidden choices):** explicit off-limits tech or boundaries (e.g., no new runtime/framework, reuse existing repo error/DB primitives, strict privacy/DB ownership).
   - **UI state matrix:** per-screen `empty / loading / active / error / terminal` states and action-enable rules (when UI changes).
   - **Test seams & verification evidence:** highest seams to test behavior, plus live/screenshot evidence for UI.
   - **Vibe-code quarantine:** if a planner/designer supplied a vibe-coded prototype, never copy or refactor its code into the repo; extract only screen flows, copy, and edge cases into the contract above, then implement cleanly in repository idioms.
   - **Batch-Autonomy handoff:** once the operator approves this 1-Page Design Contract and authorizes execution (or steps away), run stages 4 → 5 continuously without stopping between intermediate stages; pause only for Always-pause or operator-named gates (such as trunk merge).
4. **Sequence Wave 0 (Obstacle & Type-Origin Pre-Flight) and Domain Cells:** Cut the work into **Wave 0** — shared contracts, DB migrations, generated artifacts, **tightening overly loose origin types/columns (`?` / `| null` looser than runtime guarantees so `no-unnecessary-condition` catches dead `??` fallbacks deterministically), and removing unclosed redundant checks/guards/boundaries** so leaf workers are not forced into R0 workarounds — followed by parallel file-disjoint **Wave 1** Domain Cells scoped per `playbooks/autopilot-stack.md` step 2 (one obstacle `O` + all attached `M`, or one cohesive domain/lifecycle family), tagged by risk tier (`F0` gate-only fast-merge, `F1` 1-seat semantic review, or `F2` 2-seat high-risk audit) and `code` / `file` / `order` dependencies. When the operator wants an auditable plan before execution, write it with `playbooks/multi-phase-plan.md`.
5. Run Autopilot-full (`playbooks/autopilot-full.md`) when the operator or repository `AGENTS.md` authorizes autonomous trunk merges, or Autopilot-stack (`playbooks/autopilot-stack.md`) when holding merges for the operator.
6. The **reflect** skill ([`../../reflect/SKILL.md`](../../reflect/SKILL.md)) turns what went wrong into skill edits.

#### From scratch

1. Settle the destination and core decisions with **grilling** ([`../../grilling/SKILL.md`](../../grilling/SKILL.md)), **domain-modeling** ([`../../domain-modeling/SKILL.md`](../../domain-modeling/SKILL.md)), **research** ([`../../research/SKILL.md`](../../research/SKILL.md)), and `playbooks/prototype.md`. If the effort spans multiple chats, keep a single `<store>/decisions.md` (Destination, Settled Decisions, Open Questions, Out of Scope) rather than spawning separate decision issues.
2. Lock the **1-Page Design Contract** (step 3 of Existing codebase).
3. Build the minimal running skeleton first with the Feature playbook (`playbooks/feature.md`): the app that runs and its first test. Once the app runs, run **create-verification-skill** ([`../../create-verification-skill/SKILL.md`](../../create-verification-skill/SKILL.md)). State: a running app that agents can drive.
4. Sequence the remaining Domain Cells and run Autopilot-stack (or Autopilot-full when the operator said to merge).
5. The **reflect** skill ([`../../reflect/SKILL.md`](../../reflect/SKILL.md)).

#### Issues with open decisions

1. Read each issue's body and comments in full. Sort the issues into three groups: decided, open decision, and held out by the operator. Show the grouping in one table.
2. Run **grilling** on the open-decision issues only. When a decision settles, add a `Decision:` comment on its issue. State: no issue in the queue holds an open decision.
3. Classify the dependency edges (`code` / `file` / `order`) per `playbooks/autopilot-stack.md` step 3, leaving held-out issues out of the queue.
4. Run the Autopilot-stack playbook on the queue, or Autopilot-full when the operator said to merge.
5. The **reflect** skill ([`../../reflect/SKILL.md`](../../reflect/SKILL.md)).

**Reply:** the path and the stage reached, the state that stage left (decisions settled, contract path, cell sequence, or verified PRs), and the next stage on offer.
