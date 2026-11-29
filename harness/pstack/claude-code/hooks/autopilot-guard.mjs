#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = process.env.CLAUDE_PLUGIN_ROOT ?? join(HERE, "..");
const STATE = join(process.env.CLAUDE_PLUGIN_DATA ?? join(homedir(), ".claude", "state", "pstack"), "autopilot");
const COMMAND = /^(pstack:)?poteto-mode$/;
const WORKER_KICKOFF = /^\s*(?:Read\s+)?[`"']?(?:\/|~\/)\S*skills\/poteto-mode\/worker\.md[`"']?(?:[\s.,:]|$)/i;
const BASH_READER = /(?:(?:^|[;&|(\n])|\b(?:do|then|else)\b)\s*(?:cat|head|tail|sed|less|more|nl|awk)\b/;
const CD_SKILLS_DIR = /(?:^|[;&|(\n])\s*cd\s+(?:--\s+)?[^\n;&|]*[/\\]skills(?:\/?(?:["'\s;&|)]|$))/;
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
const THREAD_SEND_MCP = /(?:^|__)t3_thread_send$/;
const MAX_CONSECUTIVE_NON_FRESH_SENDS = 3;
const WEEK = 7 * 24 * 60 * 60 * 1000;
const SLOTS = loadSessionStartSlots();
const MAX_CONTEXT_PART = 9000;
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

function stripQuoted(line) {
  return line.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""');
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
    const cleanLine = stripQuoted(line);
    kept.push(cleanLine);
    const match = cleanLine.match(/(?<!<)<<-?(?!<)\s*([A-Za-z_][A-Za-z0-9_]*)/);
    if (match) {
      heredocDelim = match[1];
    } else {
      const quotedDelim = line.match(/(?<!<)<<-?(?!<)\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1/);
      if (quotedDelim) heredocDelim = quotedDelim[2];
    }
  }
  return kept.join("\n").replace(/\\\r?\n/g, " ");
}

function opensPrTool(name, toolInput) {
  if (name === "Bash") return OPENS_PR.test(stripShellLiterals(toolInput?.command ?? ""));
  if (PR_MCP_CREATE.test(name)) return true;
  if (PR_MCP_UPDATE.test(name)) return toolInput?.title !== undefined || toolInput?.body !== undefined;
  return false;
}

function expandSimpleVars(text) {
  const vars = new Map();
  const assignRe = /(?:^|[;&|(\n])\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("([^"\\$]*)"|'([^']*)'|([^\s;&|()'"]+))/g;
  for (const match of text.matchAll(assignRe)) {
    const [, name, , dq, sq, bare] = match;
    vars.set(name, dq ?? sq ?? bare ?? "");
  }
  if (vars.size === 0) return text;
  return text.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g, (full, braced, bare) => {
    const key = braced ?? bare;
    return vars.has(key) ? vars.get(key) : full;
  });
}

function expandBraces(text) {
  return text.replace(/([^\s"'();|&]*)\{([A-Za-z0-9_.,/-]+)\}([^\s"'();|&]*)/g, (full, pre, body, post) => {
    const parts = body.split(",").filter(Boolean);
    if (parts.length < 2) return full;
    return parts.map((part) => `${pre}${part}${post}`).join(" ");
  });
}

function loopReadSkillNames(cmd) {
  const found = new Set();
  if (!/(?:^|[/\\"'\s=])skills(?:[/\\"'\s;)|&]|$)/.test(cmd)) return found;
  const loopRe = /\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([^;\n]+)[;\n]/g;
  for (const match of cmd.matchAll(loopRe)) {
    const [, varName, rawList] = match;
    const usesSkillMd = new RegExp(`\\$(?:${varName}|\\{${varName}\\})/SKILL\\.md(?=$|["'\\s;)|&])`);
    if (!usesSkillMd.test(cmd)) continue;
    for (const token of rawList.replace(/["']/g, " ").split(/\s+/)) {
      if (Object.hasOwn(PR_SKILLS, token)) found.add(token);
    }
  }
  return found;
}

function readTargetText(toolName, toolInput) {
  if (toolName === "Read") return String(toolInput?.file_path ?? "");
  if (toolName === "Bash") {
    const cmd = String(toolInput?.command ?? "");
    return BASH_READER.test(cmd) ? expandBraces(expandSimpleVars(cmd)) : "";
  }
  return "";
}

function matchedPrSkills(toolName, toolInput, readText) {
  const names = new Set();
  const inSkillsDir = toolName === "Bash" && readText !== "" && CD_SKILLS_DIR.test(readText);
  for (const name of Object.keys(PR_SKILLS)) {
    const skill = toolName === "Skill" && new RegExp(`(^|:)${name}$`).test(String(toolInput?.skill ?? ""));
    const skillPath = new RegExp(`(?:^|[/\\\\"'\\s])skills/${name}/SKILL\\.md(?=$|["'\\s;)|&])`);
    const relSkillPath = new RegExp(`(?:^|["'\\s/\\\\])${name}/SKILL\\.md(?=$|["'\\s;)|&])`);
    if (skill || (readText && (skillPath.test(readText) || (inSkillsDir && relSkillPath.test(readText))))) {
      names.add(name);
    }
  }
  if (toolName === "Bash" && readText !== "") {
    for (const name of loopReadSkillNames(readText)) names.add(name);
  }
  return names;
}

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const sessionId = String(input.session_id ?? "unknown").replace(/[^\w-]/g, "_");
const sessionDir = join(STATE, sessionId);
const legacyPath = join(STATE, `${sessionId}.json`);
const cronFlag = (cron) => `cron-${createHash("sha256").update(cron).digest("hex").slice(0, 16)}`;
const threadSendFile = (threadId) => join(sessionDir, `sends-${createHash("sha256").update(threadId).digest("hex").slice(0, 16)}`);

function readThreadSendCount(threadId) {
  try {
    const value = Number.parseInt(readFileSync(threadSendFile(threadId), "utf8").trim(), 10);
    return Number.isInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeThreadSendCount(threadId, count) {
  mkdirSync(sessionDir, { recursive: true });
  writeFileSync(threadSendFile(threadId), String(count));
  pruneStale();
}

function pruneStale() {
  try {
    for (const name of readdirSync(STATE)) {
      const entry = join(STATE, name);
      if (entry === sessionDir) continue;
      try {
        if (Date.now() - statSync(entry).mtimeMs > WEEK) rmSync(entry, { recursive: true, force: true });
      } catch {}
    }
  } catch {}
}

function mark(flag) {
  mkdirSync(sessionDir, { recursive: true });
  writeFileSync(join(sessionDir, flag), "");
  pruneStale();
}

function load() {
  let legacy = {};
  try {
    if (existsSync(legacyPath)) legacy = JSON.parse(readFileSync(legacyPath, "utf8"));
  } catch {}
  const loaded = new Set(legacy.loaded ?? []);
  const cronNudged = new Set(legacy.cronNudged ?? []);
  let poteto = Boolean(legacy.poteto);
  let autopilot = Boolean(legacy.autopilot);
  if (existsSync(sessionDir)) {
    if (existsSync(join(sessionDir, "poteto"))) poteto = true;
    if (existsSync(join(sessionDir, "autopilot"))) autopilot = true;
    for (const name of Object.keys(PR_SKILLS)) {
      if (existsSync(join(sessionDir, `loaded-${name}`))) loaded.add(name);
    }
  }
  return { poteto, autopilot, loaded: [...loaded], cronNudged };
}

function hasCronNudge(state, cron) {
  return state.cronNudged.has(cron) || existsSync(join(sessionDir, cronFlag(cron)));
}

const reply = (output) => process.stdout.write(JSON.stringify(output));
const deny = (reason) =>
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });

const handlers = {
  UserPromptExpansion() {
    if (!COMMAND.test(String(input.command_name ?? ""))) return;
    mark("poteto");
  },
  UserPromptSubmit() {
    if (!isWorkerKickoff(input.prompt)) return;
    mark("poteto");
  },
  PostToolUse() {
    const state = load();
    if (!state.poteto) return;
    const readText = readTargetText(input.tool_name, input.tool_input);
    for (const name of matchedPrSkills(input.tool_name, input.tool_input, readText)) {
      mark(`loaded-${name}`);
    }
    if (readText && AUTOPILOT_PLAYBOOK.test(readText)) mark("autopilot");
    if (state.autopilot && THREAD_SEND_MCP.test(String(input.tool_name ?? ""))) {
      const tid = String(input.tool_input?.threadId ?? "");
      if (tid) {
        writeThreadSendCount(tid, input.tool_input?.freshContext === true ? 0 : readThreadSendCount(tid) + 1);
      }
    }
  },
  // Claude Code truncates any single hook's additionalContext past 10,000 characters.
  SessionStart() {
    if (!load().autopilot) return;
    const index = Number(process.argv[2] ?? 0);
    if (!Number.isInteger(index) || index < 0) return;
    const parts = PLAYBOOKS.map((file) => join(PLUGIN, file)).filter(existsSync).flatMap((file) => {
      const pieces = split(readFileSync(file, "utf8"), MAX_CONTEXT_PART);
      return pieces.map((piece, pieceIndex) => `<file path="${file}" part="${pieceIndex + 1} of ${pieces.length}">\n${piece}\n</file>`);
    });
    if (index >= parts.length) return;
    const lead =
      `This session is running a pstack Autopilot program that the user started with /pstack:poteto-mode. The session was compacted or resumed, ` +
      `so the playbooks arrive in ${parts.length} parts, one per SessionStart hook, and govern the rest of the run.`;
    const overflow = index === SLOTS - 1 && parts.length > SLOTS ? `\n\nParts ${SLOTS + 1} to ${parts.length} did not fit. Read them from the files named above before acting.` : "";
    reply({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `${index === 0 ? `${lead}\n\n` : ""}${parts[index]}${overflow}` } });
  },
  PreToolUse() {
    const state = load();
    const toolName = String(input.tool_name ?? "");
    if (opensPrTool(toolName, input.tool_input)) {
      if (!state.poteto) return;
      const missing = Object.keys(PR_SKILLS).filter((name) => !state.loaded.includes(name));
      if (missing.length === 0) return;
      deny(
        `This session runs poteto-mode, and Opening a PR (<pstack>/skills/poteto-mode/playbooks/opening-a-pr.md) runs ${missing.join(", ")} ` +
          `before a PR is created or its title or body is written. Load each one and apply it to the diff and the PR text, then run this command again: ` +
          `${missing.map((name) => `${name}: ${PR_SKILLS[name]}`).join("; ")}. <pstack> is ${PLUGIN}.`,
      );
      return;
    }
    if (!state.autopilot) return;
    if (THREAD_SEND_MCP.test(toolName) && input.tool_input?.freshContext !== true) {
      const tid = String(input.tool_input?.threadId ?? "");
      const count = tid ? readThreadSendCount(tid) : 0;
      if (tid && count >= MAX_CONSECUTIVE_NON_FRESH_SENDS) {
        deny(
          `This Autopilot coordinator has already sent ${count} consecutive non-freshContext turns to thread ${tid}. ` +
            "Continuing to reuse the same LLM context across PR boundaries causes quadratic cache-read growth and compaction. " +
            "Pass `freshContext: true` with a concise (~20-line) handoff (head SHA, remaining slices, active constraints) to keep the warm worktree while resetting LLM context (Autopilot-full step 2).",
        );
        return;
      }
    }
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
      if (hasCronNudge(state, cron)) return;
      mark(cronFlag(cron));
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
