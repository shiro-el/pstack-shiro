import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const hook = join(import.meta.dirname, "..", "..", "pstack", "docs", "harness", "claude-code-hooks", "autopilot-guard.mjs");
const runtime = process.env.AUTOPILOT_GUARD_RUNTIME || "node";
let dir: string;
let transcript: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "autopilot-guard-"));
  transcript = join(dir, "transcript.jsonl");
  writeFileSync(transcript, "");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fire(event: string, fields: Record<string, unknown> = {}) {
  const input = { session_id: "s1", transcript_path: transcript, hook_event_name: event, ...fields };
  const run = spawnSync(runtime, [hook], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_PLUGIN_DATA: dir }, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}
const invoke = (args: string) => fire("UserPromptExpansion", { command_name: "pstack:poteto-mode", command_args: args });
const tool = (tool_name: string, tool_input: Record<string, unknown>) => fire("PostToolUse", { tool_name, tool_input });
const stop = (message: string) => fire("Stop", { last_assistant_message: message });
const asks = () => !fire("PreToolUse", { tool_name: "AskUserQuestion", tool_input: {} }).includes('"deny"');
const playbook = (name: string) => `/plugin/skills/poteto-mode/playbooks/${name}.md`;

test("an Idea to PRs run that only names Autopilot as a later stage can still ask the operator", () => {
  invoke("take this idea to PRs, then autopilot-stack the queue");
  tool("Read", { file_path: playbook("idea-to-prs") });
  tool("TodoWrite", { todos: [{ content: "Run the Autopilot-stack playbook on the queue" }] });
  stop("Path: Existing codebase. Next stage after grilling is autopilot-stack.");
  assert.ok(asks(), "grilling stage keeps AskUserQuestion");
});

test("reading an Autopilot playbook in a later turn of a poteto-mode session holds the run to it", () => {
  invoke("take this idea to PRs");
  stop("Path: Existing codebase.");
  tool("Read", { file_path: playbook("autopilot-stack") });
  assert.ok(!asks(), "Autopilot run denies AskUserQuestion");
});

test("a full autopilot request holds the run once its playbook is read", () => {
  invoke("full autopilot on .scratch/export/issues");
  tool("Bash", { command: `cat ${playbook("autopilot-full")}` });
  assert.ok(!asks(), "Autopilot run denies AskUserQuestion");
});

test("reading an Autopilot playbook outside poteto-mode leaves the session alone", () => {
  tool("Read", { file_path: playbook("autopilot-stack") });
  assert.ok(asks(), "no poteto-mode, no Autopilot");
});

const kickoff = (text: string) => fire("UserPromptSubmit", { prompt: text });
const opens = (command: string) => !fire("PreToolUse", { tool_name: "Bash", tool_input: { command } }).includes('"deny"');
const loadPrSkills = () => {
  for (const name of ["deslop", "no-comments", "technical-writing", "unslop"]) tool("Read", { file_path: `/plugin/skills/${name}/SKILL.md` });
};

test("a poteto-mode child cannot open a PR before it loads the Opening a PR skills", () => {
  kickoff("[marker]\n/plugin/skills/poteto-mode/worker.md Read your full brief at /x/BRIEF.md");
  assert.ok(!opens("cd /repo && gh pr create --base main --title t --body b"), "PR create denied");
  loadPrSkills();
  assert.ok(opens("cd /repo && gh pr create --base main --title t --body b"), "PR create allowed once loaded");
});

test("rewriting a PR body counts as opening a PR, a status read does not", () => {
  invoke("issue #1");
  assert.ok(opens("gh pr view 12 --json body"), "read allowed");
  assert.ok(!opens("gh pr edit 12 --body-file /tmp/body.md"), "body rewrite denied");
});

test("a session that never ran poteto-mode opens PRs freely", () => {
  kickoff("fix the typo in README");
  assert.ok(opens("gh pr create --fill"), "no poteto-mode, no gate");
});

const opensMcp = (tool_name: string, tool_input: Record<string, unknown>) =>
  !fire("PreToolUse", { tool_name, tool_input }).includes('"deny"');

test("a poteto-mode child cannot bypass the Opening a PR gate via T3 MCP pull_request_create or title/body update", () => {
  kickoff("Read /plugin/skills/poteto-mode/worker.md before anything else.\nImplement issue #1");
  assert.ok(!opensMcp("mcp__t3-code__pull_request_create", { title: "feat: x", body: "why" }), "MCP PR create denied");
  assert.ok(!opensMcp("mcp__t3-code__pull_request_update", { number: 1, body: "updated" }), "MCP PR body update denied");
  assert.ok(opensMcp("mcp__t3-code__pull_request_update", { number: 1, draft: false }), "non-text MCP PR update allowed");
  loadPrSkills();
  assert.ok(opensMcp("mcp__t3-code__pull_request_create", { title: "feat: x", body: "why" }), "MCP PR create allowed once loaded");
  assert.ok(opensMcp("mcp__t3-code__pull_request_update", { number: 1, body: "updated" }), "MCP PR body update allowed once loaded");
});

test("casual mention of worker.md or ls/git log of playbooks does not falsely activate poteto-mode or Autopilot", () => {
  kickoff("What does pstack/skills/poteto-mode/worker.md do?");
  assert.ok(opens("gh pr create --fill"), "casual mention does not activate poteto-mode");

  invoke("review the hook");
  tool("Bash", { command: "ls playbooks/autopilot-full.md" });
  tool("Bash", { command: "git log -n 1 -- pstack/skills/poteto-mode/playbooks/autopilot-stack.md" });
  assert.ok(asks(), "ls and git log do not lock the session into Autopilot");
});

test("PR gate catches multiline, wrapped, and -R CLI calls without false-positiving on quotes or heredocs", () => {
  kickoff("[T3 Code: delegated]\n\nAct as the implementation sub-agent.\n\nRead /plugin/skills/poteto-mode/worker.md before anything else.");
  assert.ok(!opens("gh -R o/r pr create --fill"), "-R flag caught");
  assert.ok(!opens("env GH_TOKEN=x /usr/bin/gh pr create"), "env + full path caught");
  assert.ok(!opens('gh pr edit 12 --add-label "a&b" --body "why"'), "quoted & before --body caught");
  assert.ok(!opens('gh pr edit 12 \\\n  --title "fix"'), "multiline continuation caught");
  assert.ok(!opens("gh pr edit 12 -bfoo"), "attached short flag caught");
  assert.ok(opens("echo 'example; gh pr create'"), "quoted literal not blocked");
  assert.ok(opens("cat <<'EOF' > /tmp/note.md\ngh pr create --fill\nEOF"), "heredoc body not blocked");
});

test("SKILL.md load detection rejects .bak suffixes and non-reading echo commands", () => {
  invoke("issue #2");
  tool("Read", { file_path: "/plugin/skills/deslop/SKILL.md.bak" });
  tool("Bash", { command: "echo /plugin/skills/unslop/SKILL.md" });
  assert.ok(!opens("gh pr create --fill"), "fake reads do not satisfy PR skill gate");
});

test("malformed cron expressions such as */0 or reversed ranges return cleanly without hanging", () => {
  invoke("autopilot");
  tool("Read", { file_path: playbook("autopilot-full") });
  const zeroStep = fire("PreToolUse", { tool_name: "CronCreate", tool_input: { cron: "*/0 * * * *" } });
  const reversed = fire("PreToolUse", { tool_name: "CronCreate", tool_input: { cron: "5-1 * * * *" } });
  assert.equal(zeroStep, "", "*/0 does not hang or deny with bogus gap");
  assert.equal(reversed, "", "reversed range does not deny with bogus 11520m gap");
});

test("four concurrent PostToolUse skill reads never lose state", async () => {
  const skills = ["deslop", "no-comments", "technical-writing", "unslop"];
  for (let round = 0; round < 10; round++) {
    const sid = `parallel-${round}`;
    fire("UserPromptExpansion", { session_id: sid, command_name: "pstack:poteto-mode" });
    await Promise.all(
      skills.map(
        (name) =>
          new Promise<void>((resolve, reject) => {
            const child = spawn(runtime, [hook], { env: { ...process.env, CLAUDE_PLUGIN_DATA: dir } });
            child.on("error", reject);
            child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
            child.stdin.end(
              JSON.stringify({
                session_id: sid,
                hook_event_name: "PostToolUse",
                tool_name: "Read",
                tool_input: { file_path: `/plugin/skills/${name}/SKILL.md` },
              }),
            );
          }),
      ),
    );
    const out = fire("PreToolUse", { session_id: sid, tool_name: "Bash", tool_input: { command: "gh pr create --fill" } });
    assert.equal(out, "", `round ${round}: all 4 concurrent reads recorded`);
  }
});

test("apostrophes inside double quotes and here-strings do not hide a subsequent gh pr create", () => {
  invoke("issue #3");
  assert.ok(!opens('git commit -m "don\'t" && gh pr create --title x --body "it\'s"'), "apostrophe in double quotes does not swallow gh pr create");
  assert.ok(!opens("cat <<<foo\ngh pr create --fill"), "here-string <<< does not swallow following lines");
  assert.ok(!opens('echo "a <<EOF"\ngh pr create --fill'), "quoted << does not start a heredoc");
});

test("Bash PR skill reads via cd .../skills, brace expansion, and for-loops satisfy the gate without allowing fake reads", () => {
  // 1. Relative paths after `cd .../skills`
  fire("UserPromptExpansion", { session_id: "rel-cd", command_name: "pstack:poteto-mode" });
  fire("PostToolUse", {
    session_id: "rel-cd",
    tool_name: "Bash",
    tool_input: { command: "cd /plugin/view/skills && sed -n 1,200p deslop/SKILL.md; cat no-comments/SKILL.md technical-writing/SKILL.md unslop/SKILL.md" },
  });
  assert.equal(fire("PreToolUse", { session_id: "rel-cd", tool_name: "mcp__t3-code__pull_request_create", tool_input: { title: "t", body: "b" } }), "");

  // 2. Brace expansion
  fire("UserPromptExpansion", { session_id: "brace", command_name: "pstack:poteto-mode" });
  fire("PostToolUse", {
    session_id: "brace",
    tool_name: "Bash",
    tool_input: { command: "cat /plugin/view/skills/{deslop,no-comments,technical-writing,unslop}/SKILL.md" },
  });
  assert.equal(fire("PreToolUse", { session_id: "brace", tool_name: "mcp__t3-code__pull_request_create", tool_input: { title: "t", body: "b" } }), "");

  // 3. Shell variable + for-loop
  fire("UserPromptExpansion", { session_id: "for-loop", command_name: "pstack:poteto-mode" });
  fire("PostToolUse", {
    session_id: "for-loop",
    tool_name: "Bash",
    tool_input: { command: 'S=/plugin/view/skills; for f in deslop no-comments technical-writing unslop; do cat "$S/$f/SKILL.md"; done' },
  });
  assert.equal(fire("PreToolUse", { session_id: "for-loop", tool_name: "mcp__t3-code__pull_request_create", tool_input: { title: "t", body: "b" } }), "");

  // 4. Direct shell variable expansion without a loop (`P=.../skills; cat $P/<name>/SKILL.md`)
  fire("UserPromptExpansion", { session_id: "var-expand", command_name: "pstack:poteto-mode" });
  fire("PostToolUse", {
    session_id: "var-expand",
    tool_name: "Bash",
    tool_input: { command: "P=/plugin/view/skills; cat $P/deslop/SKILL.md $P/no-comments/SKILL.md ${P}/technical-writing/SKILL.md; Q=/plugin/view; sed -n 1,80p $Q/skills/unslop/SKILL.md" },
  });
  assert.equal(fire("PreToolUse", { session_id: "var-expand", tool_name: "mcp__t3-code__pull_request_create", tool_input: { title: "t", body: "b" } }), "");

  // 5. Negative: `cd /tmp`, `P=/tmp`, or `echo` in a loop must still deny
  fire("UserPromptExpansion", { session_id: "neg-loop", command_name: "pstack:poteto-mode" });
  fire("PostToolUse", {
    session_id: "neg-loop",
    tool_name: "Bash",
    tool_input: { command: 'cd /tmp && cat deslop/SKILL.md no-comments/SKILL.md technical-writing/SKILL.md unslop/SKILL.md' },
  });
  fire("PostToolUse", {
    session_id: "neg-loop",
    tool_name: "Bash",
    tool_input: { command: 'P=/tmp; cat $P/deslop/SKILL.md $P/no-comments/SKILL.md $P/technical-writing/SKILL.md $P/unslop/SKILL.md' },
  });
  fire("PostToolUse", {
    session_id: "neg-loop",
    tool_name: "Bash",
    tool_input: { command: 'S=/plugin/view/skills; for f in deslop no-comments technical-writing unslop; do echo "$S/$f/SKILL.md"; done' },
  });
  assert.ok(
    fire("PreToolUse", { session_id: "neg-loop", tool_name: "mcp__t3-code__pull_request_create", tool_input: { title: "t", body: "b" } }).includes('"deny"'),
    "non-skills cd, non-skills var, and echo loop do not satisfy PR skill gate",
  );
});

test("denies 4th consecutive non-freshContext t3_thread_send to the same cell thread and resets after freshContext: true", () => {
  const sid = "cell-fresh-ctx";
  const tid = "thread-cell-8395";
  fire("UserPromptExpansion", { session_id: sid, command_name: "pstack:poteto-mode" });
  fire("PostToolUse", { session_id: sid, tool_name: "Read", tool_input: { file_path: "/plugin/skills/poteto-mode/playbooks/autopilot-full.md" } });

  for (let i = 1; i <= 3; i += 1) {
    assert.equal(
      fire("PreToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: `turn ${i}` } }),
      "",
      `non-fresh send ${i} is allowed for in-PR fix rounds`,
    );
    fire("PostToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: `turn ${i}` } });
  }

  const denied = fire("PreToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: "turn 4" } });
  assert.ok(denied.includes('"deny"') && denied.includes("freshContext: true"), "4th consecutive non-fresh send is denied with freshContext guidance");

  // Passing freshContext: true is allowed and resets the consecutive counter.
  assert.equal(
    fire("PreToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: "next PR handoff", freshContext: true } }),
    "",
  );
  fire("PostToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: "next PR handoff", freshContext: true } });

  assert.equal(
    fire("PreToolUse", { session_id: sid, tool_name: "mcp__t3-code__t3_thread_send", tool_input: { threadId: tid, message: "new PR fix 1" } }),
    "",
    "counter resets cleanly after freshContext: true",
  );
});
