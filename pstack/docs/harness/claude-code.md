# pstack outside Cursor (Claude Code, Codex, Antigravity, T3 Code)

pstack skills use Cursor names. Outside Cursor (in Claude Code, Codex, Antigravity, or T3 Code), read this file once per session, then map each Cursor name in a skill with the tables below. `<pstack>` means the folder that holds `skills/`, `agents/`, and `docs/`. If a Cursor field has no row, drop it and say so. Never pass a field or value the tool schema rejects.

## Tools

| Cursor | Non-Cursor / T3 Code mapping |
| --- | --- |
| `Task` | In T3 Code, call `orchestrator_capabilities` once per thread before the first `delegate_task`. Use `delegate_task` for cross-model work, panels, background tasks, separate checkouts (`isolation: "worktree"`), and **every** subagent when native subagents are disabled (such as Antigravity's `t3-no-native-subagent` policy). Synchronous same-provider helpers on the current checkout may use the harness's native tool when enabled (Claude `Agent` with `run_in_background: false`; Codex `spawn_agent`). Outside T3 Code, use Claude `Agent` or Codex `spawn_agent`. |
| `AskQuestion` | `AskUserQuestion` in Claude Code, `ask_question` in Antigravity, `request_user_input` in Codex (never set `autoResolutionMs`). In non-interactive mode or subagents, do not ask interactively; apply a reversible default and report it. |
| Open a todolist | Use `TodoWrite` (Claude Code) or `update_steps` (Antigravity) if the session offers it. Otherwise skip the list; do not keep it in your reply. |
| Run another pstack skill (`/name` or "the **name** skill") | `Read` `<pstack>/skills/<name>/SKILL.md` and follow it directly. Most pstack skills set `disable-model-invocation: true`, so skill catalogs hide them and the `Skill` tool refuses them. When you tell the user to type it in Claude Code, write `/pstack:<name>`. |
| `Grep`, `Glob` | `Bash` / `run_command` with `rg` when the session has no `Grep` or `Glob`. |
| `/loop` typed by the user | Claude Code's own `/loop`. It works as the skill describes. |
| A step that tells you to run under `/loop`, arm a watcher, or wake on an event | You cannot start `/loop` yourself, so arm the wake directly. For T3 Code `delegate_task` children, just end your turn — T3 wakes you automatically when each child finishes; do not poll with `task_status`, `sleep`, or watchers. For PR waits in T3 Code, use `watch_pull_request` and end your turn. Outside T3 Code, run a command that exits on the event with `Bash` `run_in_background: true` (such as `watch-pr`), or `Monitor` with `timeout_ms` at its maximum. Only when nothing can signal the event: `ScheduleWakeup` if the user started this session with `/loop`, otherwise a one-shot `CronCreate`. Never end a turn while waiting with no wake armed. |

## Subagent fields

For Claude Code native `Agent`, map Cursor fields with the table below. For T3 Code `delegate_task`, omit `Agent`-only fields (`subagent_type`, `run_in_background`, `readonly`, `cloud_base_branch`):

- Map `environment: "cloud"` to `isolation: "worktree"` (never create a child worktree in the shell or in `task`).
- Map `run_in_background: true` to `mode: "async"`.
- Map `readonly: true` to an explicit `"do not edit files"` instruction in `task` (and verify `git status` afterward).
- **Bootstrap every `delegate_task` child:** `delegate_task` starts with only `task` (no parent history and no `subagent_type`). Put the absolute path to `<pstack>/skills/poteto-mode/worker.md` on the first line of `task`, and explicitly instruct the child to read `<pstack>/skills/poteto-mode/SKILL.md` (or `<pstack>/agents/poteto-agent.md` / `<pstack>/agents/comment-sicko.md` for specialized roles) before starting work.

| Cursor | Claude Code (`Agent`) |
| --- | --- |
| `subagent_type: generalPurpose` | `subagent_type: "general-purpose"` |
| `poteto-agent`, `comment-sicko` | `pstack:poteto-agent`, `pstack:comment-sicko` |
| `readonly: true` | `subagent_type: "Explore"`. It keeps `Bash`, so the brief also says "do not edit files", and you check `git status` afterward. |
| `readonly: false` | `general-purpose`. It keeps the session's MCP servers. |
| `environment: "cloud"` | `isolation: "worktree"`. Name the branch or commit the worker checks out. |
| `environment: "local"` | Omit. |
| `cloud_base_branch: <b>` | Tell the worker to check out `<b>` first. |
| `run_in_background: true` | Omit in Claude Code inside T3 Code (use `delegate_task` for background work, `run_in_background: false` for native `Agent`). Outside T3 Code, subagents run in the background by default and notify you when they finish. |
| `resume` | Prefer a fresh `delegate_task` with consolidated scope per `poteto-mode`'s Fresh subagents rule. For a new review or re-check, always start a new `delegate_task`, never `t3_thread_send`. In native `Agent`, spawn a new agent and paste the earlier result into its brief. |
| `file_attachments` | List the paths in the brief. |

## Models

| Cursor | Claude Code / T3 Code |
| --- | --- |
| `claude-<family>-<version>-<effort>[-fast]`, such as `claude-opus-5-5-xhigh` | In Claude Code `Agent`: `model: "opus"` and `effort: "xhigh"` (`opus`, `sonnet`, `haiku`, `fable`; drop `-fast`). In T3 Code `delegate_task`: set `target.providerInstanceId: "claudeAgent"`, the exact model ID from `orchestrator_capabilities` (e.g. `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-fable-5-2`, `claude-haiku-5-5`), and `target.options: { effort: "<effort>" }`. |
| A `gemini-*` or `gpt-*` slug | In T3 Code, run it via `delegate_task` on `antigravity` or `codex` using the exact model ID and options from `orchestrator_capabilities`. Map `gemini-4-neon-<level>` / `gemini-4-hydrogen-<level>` to `model: "gemini-4-neon"` / `"gemini-4-hydrogen"` with `options: { thought_level: "<level>" }`. For Codex, map `(<effort>)` to `options.reasoningEffort` and honor `~/.claude/rules/pstack-models.md` (`serviceTier: "priority"` for `gpt-6.2-astra`, `"default"` for `gpt-6-luna`; do not pass `"ultrafast"` to `gpt-6.2-astra`). Outside T3 Code, omit `model` so `Agent` runs on the session model, and say so. |
| `auto` or `inherit-parent` | Omit `model` (or `target` in `delegate_task`). |
| The `pstack-models.mdc` rule, `~/.cursor/rules/pstack-models.mdc` | `~/.claude/rules/pstack-models.md` (shared with Codex via `global-guidance.py` and Antigravity via rules symlink). `\|` separates preferred/fallback choices for a single agent; `,` separates concurrent seats in a panel or judge pool. Role lines in `pstack-models.md` take precedence over `poteto-mode`'s "Match the model to the job" table (use `## Tier defaults` in `pstack-models.md` when stepping up/down). |
| A panel line (`arena runners`, `architect runners`, `debate panel`, `interrogate reviewers`) | In T3 Code, spawn one `delegate_task` per comma-separated seat across the listed providers (`claudeAgent`, `antigravity`, `codex`). |
| A cross-judge pool (`arena cross-judge pool`, `debate judge pool`) | Pick an entry from a vendor other than the parent thread and run it via `delegate_task`. |

## T3 Code subagents

In T3 Code, call `orchestrator_capabilities` once per thread before spawning, then use `delegate_task` for cross-model work, multi-family panels (`interrogate`, `architect`, `arena`, `debate`), isolated worktrees, background tasks, and any Antigravity subagent (where native subagent tools are disabled). Each child appears as a thread in the T3 UI where the user can inspect or steer it directly.

- **No polling or wait scripts:** launch `delegate_task` children and end your turn. T3 wakes you automatically when a child finishes, and delivers its final reply to you.
- **Name the provider, model, and effort** in your reply for every child you start, and reference its T3 thread by its `link` verbatim.
- **Debate rounds:** keep each debater in its own T3 child thread across rounds, or pass prior round files in the next turn's brief.
- **Long briefs:** put a long brief in a file and pass its path. Keep the absolute path to [worker.md](../../skills/poteto-mode/worker.md) on the first line of the initial kickoff, and instruct the child to read [SKILL.md](../../skills/poteto-mode/SKILL.md) (or the assigned agent prompt under `<pstack>/agents/`) even when the task brief is a file.
- **Large coordinator runs:** for more than three parallel agents or a ticket DAG, start one coordinator (`coordinator` role in `~/.claude/rules/pstack-models.md`) that manages workers and tracks progress in a state file (`STATE.md`).

## setup-pstack

Follow its steps and write the role lines to `~/.claude/rules/pstack-models.md` (with no frontmatter; Antigravity and Codex load it automatically). Preserve custom roles (`coordinator`, `ad-hoc`), `\|` fallback lists, and explicit `gemini-4-*` choices instead of replacing them with Cursor defaults.

## Paths

| Cursor | Non-Cursor / T3 Code |
| --- | --- |
| `.cursor/skills/`, `~/.cursor/skills/` | `.claude/skills/`, `~/.claude/skills/`, `~/.agents/skills/` (`<pstack>` is `~/.local/share/pstack/view` or the installed Claude plugin root). |
| `~/.cursor/plugins/`, `.cursor-plugin/plugin.json` | `~/.claude/plugins/`, `.claude-plugin/plugin.json` |
| `.cursor/rules/*.mdc`, always-applied rules | `CLAUDE.md`, or `AGENTS.md` when no `CLAUDE.md` exists. Non-Cursor harnesses never read `.mdc` files. The model rule is the exception. See Models. |
| `https://github.com/cursor/plugins/blob/main/pstack/<path>` | `<pstack>/<path>` when that file exists. The plugin ships `skills/`, `agents/`, `docs/guide/`, and `README.md`. Read the local copy and never fetch it. Give the user the URL when they need a link. |
| The agent store: the root agent's store, the agent store's `docs/`, the Project store, and the Project tracker (`notes.md`) | `~/.claude/state/pstack/store/<repo>-<task-slug>/`. Non-Cursor system prompts name no store, so the root creates this folder when the run starts and puts its absolute path in every brief. Every agent in the run uses the path its brief names and never makes its own. The decision trail, the agent records, `docs/`, and `notes.md` all go in it. An agent that takes over a run with no path finds the folder there by repo and task. |
| Transcripts in `~/.cursor/projects/<slug>/agent-transcripts/` | `~/.claude/projects/<slug>/<session>.jsonl` (or `session-db sql` when available). The slug is the workspace path with each `/` and `.` changed to `-`, so `/Users/you/proj` is `-Users-you-proj`. The newest `.jsonl` directly in that folder is the current session. Its `<session>/subagents/` folder holds subagent transcripts. Read only this workspace's folder. |

## Cursor-only features

Non-Cursor harnesses have no Cursor Automations, Bugbot, or Cursor cloud agents. When a step needs one, put one line in your reply, `Skipped outside Cursor: <step>. <reason>.`, then go on to the next step. Do not stop, ask, or retry. When a later step needs what the skipped step made, such as a URL or a key, leave a placeholder and name it in the line.

| Cursor | Non-Cursor / T3 Code |
| --- | --- |
| Cursor Automations: routines, `update_state` routine calls, `api2.cursor.sh/automations` webhooks, routine wakes, and `SendToUser` secret requests | Skip with the line. |
| Bugbot | Bugbot comments on a GitHub PR are ordinary review threads, so triage them with the forge command that the step gives. Skip a step that starts, waits for, or configures Bugbot when the PR has no Bugbot check or comment. |
| Cursor cloud agents | `environment: "cloud"` maps to `isolation: "worktree"`, as in Subagent fields. Skip a step that needs the cloud agent itself, such as its dashboard status or its own machine. |
| A built-in PR tool | In T3 Code, use `pull_request_*` MCP tools when present (and `link_pull_request` when a forge CLI creates or updates a PR). Otherwise use the forge command that the step gives, such as `gh pr create`. That is not a skip, so write no line. |
