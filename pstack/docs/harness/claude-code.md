# pstack harness adapter (T3 Code: Claude Code, Codex, Antigravity)

Upstream pstack skills use Cursor tool and field names, but this environment runs in T3 Code across Claude Code, Codex, and Antigravity (never Cursor). Read this file once per session and map every upstream name with the tables below. `<pstack>` is the folder that holds `skills/`, `agents/`, and `docs/` (`~/.local/share/pstack/view` or the Claude plugin root). Drop any unmapped Cursor field and say so; never pass a field or value the live tool schema rejects.

## Tools

| Upstream skill name | T3 Code / local harness mapping |
| --- | --- |
| `Task` | Call `orchestrator_capabilities` once per thread before the first `delegate_task`. Use `delegate_task` for cross-model work, panels, background agents, isolated worktrees (`isolation: "worktree"`), and **every** subagent on Antigravity (`t3-no-native-subagent` disables native subagents). Synchronous same-provider helpers on the current checkout may use Claude `Agent` (`run_in_background: false`) or Codex `spawn_agent`. |
| `AskQuestion` | `AskUserQuestion` (Claude Code), `ask_question` (Antigravity), or `request_user_input` (Codex, never set `autoResolutionMs`). Subagents never ask the operator interactively: apply a reversible default and report it to the parent. |
| Open a todolist | `update_steps` (Antigravity) or `TodoWrite` (Claude Code) when offered. Otherwise skip the list; do not keep it in your reply. |
| Run another pstack skill (`/name` or "the **name** skill") | `Read` `<pstack>/skills/<name>/SKILL.md` directly and follow it. Most pstack skills set `disable-model-invocation: true`, so skill catalogs hide them and the `Skill` tool refuses them. When telling the user to type a command in Claude Code, write `/pstack:<name>`. |
| `Grep`, `Glob` | `rg` via `Bash` / `run_command` when no dedicated search tool exists. |
| `/loop` typed by the user | Claude Code's own `/loop`. |
| A step that tells you to run under `/loop`, arm a watcher, or wake on an event | Never poll (`task_status`, `sleep`, `gh --watch`, watchers). For `delegate_task` children, end your turn — T3 wakes you when each child finishes. For PR waits, call `watch_pull_request` and end your turn (children never watch PRs). Outside T3 wakes, use a background `Bash` waiter or `Monitor`; only when nothing can signal the event, use a one-shot `schedule` / `CronCreate` / `ScheduleWakeup`. |

## Subagent fields

Every `delegate_task` child starts with only `task` (no parent history and no `subagent_type`). Always make the first line of `task` `Read <pstack>/skills/poteto-mode/worker.md before anything else.`, and include the absolute path to `<pstack>/skills/poteto-mode/SKILL.md` (or `<pstack>/agents/<agent>.md` for specialized roles) so the child loads the full workflow before touching target files.

| Upstream field | T3 Code `delegate_task` (primary) | Synchronous same-provider native (`Agent` / `spawn_agent`) |
| --- | --- | --- |
| `subagent_type: generalPurpose` | Omit; set `role` (`implementation`, `research`, `review`, `design`, `test`, `general`). | `subagent_type: "general-purpose"` (Claude) |
| `poteto-agent`, `comment-sicko` | Omit `subagent_type`; include the absolute path to `<pstack>/agents/poteto-agent.md` or `<pstack>/agents/comment-sicko.md` in `task` and instruct the child to read it first. | `pstack:poteto-agent`, `pstack:comment-sicko` (Claude) |
| `readonly: true` | Put an explicit `"do not edit files"` instruction in `task` and verify `git status` afterward. | `subagent_type: "Explore"` + `"do not edit files"` (Claude) |
| `readonly: false` | Default (`delegate_task` inherits full workspace tools). | `general-purpose` (Claude) |
| `environment: "cloud"` | `isolation: "worktree"`. Never create a child worktree in the shell or in `task`. | `isolation: "worktree"` (Claude) |
| `environment: "local"` | `isolation: "shared"` (default). | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to fetch and branch from `<b>` inside its worktree (or use `t3_thread_launch` only when the user asked for a top-level thread). | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | `mode: "async"` (default). Never launch background Claude `Agent`. | Must be `run_in_background: false` in T3 Code. |
| `resume` | Prefer a fresh `delegate_task` with consolidated scope per `poteto-mode`'s Fresh subagents rule. Every new review or re-check is a new `delegate_task`, never `t3_thread_send`. When reusing a warm Domain Cell worktree across PRs, keep context only for fix rounds of the active PR and pass `t3_thread_send({ freshContext: true })` with a concise (~20-line) handoff at every PR merge boundary so worktree lifetime stays decoupled from LLM context accumulation. | Spawn a new agent and paste the earlier result into its brief. |
| `file_attachments` | List the absolute paths in `task`. | List the paths in the brief. |

## Models

`~/.claude/rules/pstack-models.md` is the single model and workflow-gating table shared by Claude Code, Codex (`global-guidance.py`), and Antigravity (rules symlink). Together with the target repository's `AGENTS.md`, it takes precedence over `poteto-mode` defaults for role models, branch flow (`main` + `staged/after-deploy` vs staging branches), 3-tier risk-gated review (`F0`/`F1`/`F2`), and CONWIP caps (use `## Tier defaults` in `pstack-models.md` when stepping up/down). Always verify exact IDs and options against `orchestrator_capabilities`.

| Upstream / `pstack-models.md` entry | T3 Code `delegate_task` `target` | Claude `Agent` (synchronous fallback) |
| --- | --- | --- |
| `claude-fable (<effort>)` / `claude-opus (<effort>)` / `claude-sonnet (<effort>)` / `claude-haiku (<effort>)` or `claude-<family>-<version>-<effort>[-fast]` | `providerInstanceId: "claudeAgent"`, exact model ID (`claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`), `options: { effort: "<effort>" }` | `model: "fable" \| "opus" \| "sonnet" \| "haiku"` and `effort: "<effort>"` (drop `-fast`) |
| `gemini-4-neon-<level>` / `gemini-4-hydrogen-<level>` | `providerInstanceId: "antigravity"`, `model: "gemini-4-neon"` / `"gemini-4-hydrogen"`, `options: { thought_level: "<level>" }` | Not available natively; use `delegate_task` |
| `gpt-6.2-astra (<effort>)` / `gpt-6-luna (<effort>)` | `providerInstanceId: "codex"`, `model: "gpt-6.2-astra"` (`options: { reasoningEffort, serviceTier: "default" }`; use `"priority"` only when CI/trunk is red or a human is blocked right now) or `"gpt-6-luna"` (`options: { reasoningEffort, serviceTier: "default" }`). Never pass `serviceTier: "ultrafast"` to `gpt-6.2-astra`, and never route `role: "review"` to `gpt-6.2-sol`. | Not available natively; use `delegate_task` |
| `auto` or `inherit-parent` | Omit `target` (or omit `model`). | Omit `model`. |
| `pstack-models.mdc` / `~/.cursor/rules/pstack-models.mdc` | Read `~/.claude/rules/pstack-models.md`. `\|` separates preferred/fallback choices; `,` separates concurrent panel seats. | Same file. |
| Panel (`arena runners`, `architect runners`, `debate panel`, `interrogate reviewers`) | Spawn one `delegate_task` per comma-separated seat across `claudeAgent`, `antigravity`, and `codex`. | Use `delegate_task`. |
| Cross-judge pool (`arena cross-judge pool`, `debate judge pool`) | Pick an entry from a vendor other than the parent thread and run via `delegate_task`. | Use `delegate_task`. |

## T3 Code subagent hygiene

- **No polling or wait scripts:** launch `delegate_task` children and end your turn. T3 wakes you when each child finishes. Stop unneeded children with `task_cancel`, never `t3_thread_interrupt`.
- **Report every child clearly:** name the provider, model, and effort, and cite each child thread by its `link` verbatim.
- **Debate rounds:** keep each debater in its own T3 child thread across rounds, or pass prior round files in the next turn's brief.
- **Long briefs:** put a long brief in a file and pass its path. Keep the absolute path to [worker.md](../../skills/poteto-mode/worker.md) on line 1 of `task` and tell the child to read [SKILL.md](../../skills/poteto-mode/SKILL.md) (or the assigned `<pstack>/agents/<agent>.md`).
- **Large coordinator runs:** keep orchestration strictly two-tier (`root → Domain Cell owners + cross-vendor verifiers`, `depth <= 1`) rather than spawning middle lane-coordinator layers, and enforce the CONWIP and per-vendor caps in `~/.claude/rules/pstack-models.md` (`<= 4–6` concurrent writers per shared generated-file or schema hub) tracked in `STATE.md`. Default independent review to the 3-tier risk table (`F0`/`F1`/`F2`) in `~/.claude/rules/pstack-models.md`. Decouple worktree lifetime from LLM context lifetime by passing `t3_thread_send({ freshContext: true })` with a ~20-line handoff at PR merge boundaries instead of letting one cell accumulate context across multiple merged PRs.

## setup-pstack

Write role lines to `~/.claude/rules/pstack-models.md` (no frontmatter; Antigravity and Codex load it automatically). Preserve custom roles (`coordinator`, `ad-hoc`), `\|` fallback lists, `serviceTier` comments, and explicit `gemini-4-*` / `gpt-*` choices.

## Paths

| Upstream Cursor path | Local path |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `~/.local/share/pstack/view/skills/`, `~/.agents/skills/`, `~/.claude/skills/` |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | `~/.claude/plugins/`, `.claude-plugin/plugin.json` |
| `.cursor/rules/*.mdc`, always-applied rules | `AGENTS.md` / `CLAUDE.md` and `~/.claude/rules/` (never `.mdc`). |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when present locally (`skills/`, `agents/`, `docs/guide/`, `README.md`). Read locally; never fetch. |
| The agent store: the root agent's store, the agent store's `docs/`, the Project store, and the Project tracker (`notes.md`) | `~/.claude/state/pstack/store/<repo>-<task-slug>/`. Root creates it at run start and passes its absolute path in every brief; every agent uses that path. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | Query `session-db sql` (preferred), or read `~/.claude/projects/<slug>/<session>.jsonl` (workspace path with `/` and `.` replaced by `-`). |

## Cursor-only features

Cursor Automations, Bugbot triggers, and Cursor cloud-agent dashboards do not exist here. Skip any step that requires them with one line — `Skipped (Cursor-only): <step>. <reason>.` — and continue without stopping or retrying.

| Upstream feature | Local handling |
| --- | --- |
| Cursor Automations (`update_state` routines, `api2.cursor.sh/automations`, routine wakes, `SendToUser` secret requests) | Skip with the one-line note. For secrets, use T3 `request_secret` when appropriate. |
| Bugbot | Treat existing Bugbot comments on a GitHub PR as normal review threads via `gh` / `pull_request_*`; skip steps that configure or wait for Bugbot when none is present. |
| Cursor cloud agents | `environment: "cloud"` maps to `delegate_task` `isolation: "worktree"`. Skip cloud-agent dashboard steps. |
| Built-in PR tool | Use T3 `pull_request_*` MCP tools when listed (and `link_pull_request` after any `gh` / `origin` PR creation); otherwise use `gh pr ...` (or `origin pr ...` if configured). That is not a skip. |
