#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = process.env.CLAUDE_PLUGIN_ROOT ?? join(HERE, "..");
const STATE = join(process.env.CLAUDE_PLUGIN_DATA ?? join(homedir(), ".claude", "state", "pstack"), "autopilot");
const COMMAND = /^(pstack:)?poteto-mode$/;
const WORKER_KICKOFF = /^\s*(?:Read\s+)?[`"']?(?:\/|~\/)\S*skills\/poteto-mode\/worker\.md[`"']?(?:[\s.,:]|$)/i;
const BASH_READER = /\b(?:cat|head|tail|sed|less|more|nl|awk)\b/;
const AUTOPILOT_PLAYBOOK = /(?:^|[/\\"'\s])playbooks\/autopilot-(?:full|stack)\.md(?=$|["'\s;)|&])/;
const PR_SKILLS = {
  deslop: "Read `<pstack>/skills/deslop/SKILL.md`",
  "no-comments": "Read `<pstack>/skills/no-comments/SKILL.md`",
  "technical-writing": "Read `<pstack>/skills/technical-writing/SKILL.md`",
  unslop: "Read `<pstack>/skills/unslop/SKILL.md`",
};
const OPENS_PR =
  /(?:^|[;&|(\n]|\$\()\s*(?:(?:env|command)\s+)*(?:\w+=\S*\s+)*(?:(?:\S+\/)?(?:gh|origin))\s+(?:(?:-R|--repo)(?:\s+\S+|=\S+)\s+)*pr\s+(?:create\b|edit\b[^;&|\n]*\s(?:--body(?:=|\b)|--body-file(?:=|\b)|--title(?:=|\b)|-[bFt]))/;
const PR_MCP_CREATE = /(?:^|__)pull_request_create$/;
const PR_MCP_UPDATE = /(?:^|__)pull_request_update$/;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const SLOTS = loadSessionStartSlots();
const PART = 9000;
const PLAYBOOKS = [
  "skills/poteto-mode/SKILL.md",
  "skills/poteto-mode/playbooks/autopilot-full.md",
  "skills/poteto-mode/playbooks/autopilot-stack.md",
];

function loadSessionStartSlots() {
  try {
    const config = JSON.parse(readFileSync(join(HERE, "hooks.json"), "utf8"));
    const count = config?.hooks?.SessionStart?.[0]?.hooks?.length;
    return Number.isInteger(count) && count > 0 ? count : 6;
  } catch {
    return 6;
  }
}

function isWorkerKickoff(prompt) {
  const lines = String(prompt ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);
  return lines.some((line) => WORKER_KICKOFF.test(line));
}

function stripShellLiterals(command) {
  const lines = String(command ?? "").split("\n");
  const kept = [];
  let heredocDelim = null;
  for (const line of lines) {
    if (heredocDelim !== null) {
      if (line.replace(/^\t+/, "") === heredocDelim) heredocDelim = null;
      continue;
    }
    kept.push(line);
    const match = line.match(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/);
    if (match) heredocDelim = match[2];
  }
  return kept
    .join("\n")
    .replace(/\\\r?\n/g, " ")
    .replace(/'[^']*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""');
}

function opensPrTool(name, toolInput) {
  if (name === "Bash") return OPENS_PR.test(stripShellLiterals(toolInput?.command ?? ""));
  if (PR_MCP_CREATE.test(name)) return true;
  if (PR_MCP_UPDATE.test(name)) return toolInput?.title !== undefined || toolInput?.body !== undefined;
  return false;
}

function readTargetText(toolName, toolInput) {
  if (toolName === "Read") return String(toolInput?.file_path ?? "");
  if (toolName === "Bash") {
    const cmd = String(toolInput?.command ?? "");
    return BASH_READER.test(cmd) ? cmd : "";
  }
  return "";
}

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const path = join(STATE, `${String(input.session_id ?? "unknown").replace(/[^\w-]/g, "_")}.json`);
const load = () => {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  } catch {
    return {};
  }
};
// Kept past SessionEnd because Claude Code also fires SessionEnd on /resume.
const save = (state) => {
  mkdirSync(STATE, { recursive: true });
  for (const name of readdirSync(STATE)) {
    const old = join(STATE, name);
    try {
      if (Date.now() - statSync(old).mtimeMs > WEEK) rmSync(old, { force: true });
    } catch {}
  }
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, path);
};
const reply = (output) => process.stdout.write(JSON.stringify(output));
const deny = (reason) =>
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });

const handlers = {
  UserPromptExpansion() {
    if (!COMMAND.test(String(input.command_name ?? ""))) return;
    save({ ...load(), poteto: true });
  },
  UserPromptSubmit() {
    if (!isWorkerKickoff(input.prompt)) return;
    const state = load();
    if (!state.poteto) save({ ...state, poteto: true });
  },
  PostToolUse() {
    const state = load();
    if (!state.poteto) return;
    const loaded = new Set(state.loaded ?? []);
    const readText = readTargetText(input.tool_name, input.tool_input);
    for (const name of Object.keys(PR_SKILLS)) {
      const skill = input.tool_name === "Skill" && new RegExp(`(^|:)${name}$`).test(String(input.tool_input?.skill ?? ""));
      const skillPath = new RegExp(`(?:^|[/\\\\"'\\s])skills/${name}/SKILL\\.md(?=$|["'\\s;)|&])`);
      if (skill || (readText && skillPath.test(readText))) loaded.add(name);
    }
    const autopilot = state.autopilot || (Boolean(readText) && AUTOPILOT_PLAYBOOK.test(readText));
    if (loaded.size !== (state.loaded ?? []).length || autopilot !== Boolean(state.autopilot))
      save({ ...state, loaded: [...loaded], ...(autopilot ? { autopilot: true } : {}) });
  },
  // Claude Code files away any additionalContext over 10,000 characters, measuring each hook's output on its own,
  // so hooks.json runs one SessionStart hook per part and each emits the part named by its argument.
  SessionStart() {
    if (!load().autopilot) return;
    const parts = PLAYBOOKS.map((file) => join(PLUGIN, file)).filter(existsSync).flatMap((file) => {
      const pieces = split(readFileSync(file, "utf8"), PART);
      return pieces.map((piece, index) => `<file path="${file}" part="${index + 1} of ${pieces.length}">\n${piece}\n</file>`);
    });
    const index = Number(process.argv[2] ?? 0);
    const lead =
      `This session is running a pstack Autopilot program that the user started with /pstack:poteto-mode. The conversation was just compacted, ` +
      `so the summary omits the playbooks. Their current text arrives in ${parts.length} parts, one per SessionStart hook, and governs the rest of the run.`;
    const overflow = index === SLOTS - 1 && parts.length > SLOTS ? `\n\nParts ${SLOTS + 1} to ${parts.length} did not fit. Read them from the files named above before acting.` : "";
    if (index >= parts.length) return;
    reply({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `${index === 0 ? `${lead}\n\n` : ""}${parts[index]}${overflow}` } });
  },
  PreToolUse() {
    const state = load();
    const toolName = String(input.tool_name ?? "");
    if (opensPrTool(toolName, input.tool_input)) {
      if (!state.poteto) return;
      const missing = Object.keys(PR_SKILLS).filter((name) => !(state.loaded ?? []).includes(name));
      if (missing.length === 0) return;
      deny(
        `This session runs poteto-mode, and Opening a PR (<pstack>/skills/poteto-mode/playbooks/opening-a-pr.md) runs ${missing.join(", ")} ` +
          `before a PR is created or its title or body is written. Load each one and apply it to the diff and the PR text, then run this command again: ` +
          `${missing.map((name) => `${name}: ${PR_SKILLS[name]}`).join("; ")}. <pstack> is ${PLUGIN}.`,
      );
      return;
    }
    if (!state.autopilot) return;
    if (input.tool_name === "AskUserQuestion") {
      deny(
        "This session runs a pstack Autopilot program under a full-autonomy grant. A product or scope call does not stop the run: " +
          "apply the default you would recommend, keep going, and report the call in your next reply with its options and what the operator could say to reverse it " +
          "(poteto-mode Non-negotiables; Autopilot-full step 6). Gates the operator named and the Always-pause list are raised in the reply text.",
      );
    } else if (input.tool_name === "CronCreate" && input.tool_input?.recurring !== false) {
      const cron = String(input.tool_input?.cron ?? "");
      const gap = shortestGap(cron);
      if (gap === undefined) return;
      if (gap >= 60) {
        deny(
          `This recurring job fires every ${gap} minutes or more. The prompt cache lasts at most an hour, so each tick re-reads the whole conversation uncached, ` +
            "and in an Autopilot run most ticks find nothing new. Wake on events instead (Autopilot-full step 6): a background Bash wait or a Monitor per agent " +
            "that returns on its milestone, a block, its exit, or its stuck-after runtime.",
        );
        return;
      }
      const nudged = state.cronNudged ?? [];
      if (nudged.includes(cron)) return;
      save({ ...state, cronNudged: [...nudged, cron] });
      deny(
        `Before polling every ${gap} minutes, check whether a Monitor or a background Bash wait can watch the event itself, ` +
          "so you wake when it happens instead of on a clock (Autopilot-full step 6). If the work truly needs a clock, call CronCreate again with the same cron.",
      );
    }
  },
};

function shortestGap(cron) {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) return undefined;
  const ranges = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  const sets = fields.map((field, index) => expand(field, ...ranges[index]));
  if (sets.some((set) => set === undefined)) return undefined;
  if (sets[4].has(7)) sets[4].add(0);
  const [minutes, hours, days, months, weekdays] = sets;
  const anyDay = fields[2] === "*", anyWeekday = fields[4] === "*";
  const start = new Date();
  start.setSeconds(0, 0);
  let last, gap;
  for (let step = 1; step <= 8 * 24 * 60; step++) {
    const at = new Date(start.getTime() + step * 60000);
    const day = days.has(at.getDate()), weekday = weekdays.has(at.getDay());
    const dayMatch = anyDay || anyWeekday ? day && weekday : day || weekday;
    if (!minutes.has(at.getMinutes()) || !hours.has(at.getHours()) || !months.has(at.getMonth() + 1) || !dayMatch) continue;
    if (last !== undefined) gap = Math.min(gap ?? Infinity, step - last);
    last = step;
  }
  return gap ?? 8 * 24 * 60;
}

function split(text, size) {
  const pieces = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf("\n", size - 1);
    const at = cut > size / 2 ? cut + 1 : size;
    pieces.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return [...pieces, rest];
}

function expand(field, low, high) {
  const set = new Set();
  for (const part of field.split(",")) {
    const match = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
    if (!match) return undefined;
    const step = Number(match[2] ?? 1);
    if (!Number.isInteger(step) || step <= 0) return undefined;
    let from, to;
    if (match[1] === "*") {
      [from, to] = [low, high];
    } else if (match[1].includes("-")) {
      [from, to] = match[1].split("-").map(Number);
    } else {
      from = Number(match[1]);
      to = match[2] ? high : from;
    }
    if (from < low || to > high || from > to) return undefined;
    for (let value = from; value <= to; value += step) set.add(value);
  }
  return set.size > 0 ? set : undefined;
}

handlers[input.hook_event_name]?.();
