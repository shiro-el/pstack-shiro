#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";

const RULE =
	"Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.";
const LANES = /Ten lanes on `[^`<>]+` at the PR head/;
const SUB_BLOCKS = [
	"Depends on.",
	"Files.",
	"Build.",
	"You see.",
	"Verify, unit.",
	"Verify, live.",
	"Verify, perf.",
	"Review gate.",
	"Merge.",
];
const PROGRAM_H3 = ["Arm the program", "Spawn owners", "PR mechanics", "Verdict and merge", "Boot recipe"];
const PROGRAM_MARKERS = ["git show origin/main:", "background waiter", "status message"];
const HOW_TO_READ_MARKERS = [
	"One box is one unit of work",
	"names the evidence",
	"Check a box only when its evidence exists",
	"playbooks/",
	RULE,
];
const PERF_ITEMS = ["Metric.", "Probe.", "Baseline.", "Rule."];
const BOX = /^\s*- \[[ x]\] (.*)$/;
const DEPENDENCY = /^(\S.*?)\s+\((code|file|order)\)$/;

const file = process.argv[2];
if (!file) {
	console.error("Usage: node check-plan.mjs <plan.md>");
	process.exit(2);
}

const raw = fs.readFileSync(file, "utf8").split(/\r?\n/);
const problems = [];
const fail = (line, message) => problems.push(`${file}:${line}: ${message}`);

let start = 0;
if (raw[0] === "---") {
	start = raw.indexOf("---", 1) + 1;
}

const lines = [];
let fence = null;
const openingFence = (text) => {
	const match = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
	if (!match || (match[1][0] === "`" && match[2].includes("`"))) return null;
	return { char: match[1][0], length: match[1].length };
};
const closingFence = (text, opening) => {
	const match = text.match(/^ {0,3}(`+|~+)[ \t]*$/);
	return Boolean(
		match &&
		match[1][0] === opening.char &&
		match[1].length >= opening.length,
	);
};
for (let i = start; i < raw.length; i++) {
	const text = raw[i];
	const n = i + 1;
	let code = Boolean(fence);
	if (fence && closingFence(text, fence)) {
		code = false;
		fence = null;
	} else if (!fence) {
		fence = openingFence(text);
		code = Boolean(fence);
	}
	lines.push({ n, text, code });
	if (code) continue;
	const prose = text
		.replace(/(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)/g, "`")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replace(/\]\([^)]*\)/g, "]");
	if (/[\u2013\u2014]/.test(prose)) fail(n, "long dash");
	if (/[\u2018\u2019\u201c\u201d]/.test(prose)) fail(n, "curly quote");
	if (/: \S/.test(prose)) fail(n, "mid-sentence colon");
}

const h2 = (l) => (!l.code && l.text.startsWith("## ") ? l.text.slice(3).trim() : null);
const sections = [];
for (const l of lines) {
	const title = h2(l);
	if (title !== null) sections.push({ title, n: l.n, body: [] });
	else if (sections.length) sections.at(-1).body.push(l);
}
const find = (title) => sections.find((s) => s.title === title);
const bodyText = (s) => s.body.map((l) => l.text).join("\n");
const boxes = (ls) => ls.filter((l) => !l.code && BOX.test(l.text)).map((l) => ({ n: l.n, text: l.text.match(BOX)[1] }));

const h1 = lines.findIndex((l) => !l.code && l.text.startsWith("# "));
if (h1 === -1) fail(1, "no H1 title");
const howToRead = find("How to read this");
if (!howToRead) fail(1, 'no "## How to read this" section');
if (h1 !== -1 && howToRead) {
	const intro = lines.slice(h1 + 1).filter((l) => l.n < howToRead.n && l.text.trim() !== "");
	if (intro.length >= 10) fail(lines[h1].n, `intro is ${intro.length} lines, under ten required`);
	for (const marker of HOW_TO_READ_MARKERS) {
		if (!bodyText(howToRead).includes(marker)) fail(howToRead.n, `How to read this lacks "${marker}"`);
	}
}

const program = find("Program checklist");
if (!program) fail(1, 'no "## Program checklist" section');
else {
	const h3s = program.body.filter((l) => !l.code && l.text.startsWith("### ")).map((l) => l.text.slice(4).trim());
	let cursor = 0;
	for (const name of PROGRAM_H3) {
		const at = h3s.findIndex((t, i) => i >= cursor && t.startsWith(name));
		if (at === -1) fail(program.n, `Program checklist lacks "### ${name}" in order`);
		else cursor = at + 1;
	}
	for (const marker of PROGRAM_MARKERS) {
		if (!bodyText(program).includes(marker)) fail(program.n, `Program checklist lacks "${marker}"`);
	}
}

const close = find("Close the program");
if (!close) fail(1, 'no "## Close the program" section');
const programIndex = sections.indexOf(program);
const closeIndex = sections.indexOf(close);
const prSections = programIndex === -1 || closeIndex === -1 ? [] : sections.slice(programIndex + 1, closeIndex);
if (prSections.length === 0) fail(1, "no PR sections between Program checklist and Close the program");

const extractPrId = (title) => {
	const match = title.match(/\(([^()]+)\)\s*$/);
	return match ? match[1].trim() : title.trim();
};

const nodes = prSections.map((pr, index) => ({
	index,
	id: extractPrId(pr.title),
	title: pr.title,
	n: pr.n,
	codeParents: [],
	buildBoxes: 0,
	reportLine: "",
}));
const idByAlias = new Map();
for (const node of nodes) {
	idByAlias.set(node.id, node.index);
	idByAlias.set(node.title.trim(), node.index);
}

for (const [index, pr] of prSections.entries()) {
	const node = nodes[index];
	const heads = [];
	for (const l of pr.body) {
		if (l.code) continue;
		const m = l.text.match(/^\*\*([^*]+)\*\*(.*)$/);
		if (m && SUB_BLOCKS.includes(m[1])) heads.push({ name: m[1], n: l.n, rest: m[2].trim(), lines: [] });
		else if (heads.length) heads.at(-1).lines.push(l);
	}
	const names = heads.map((h) => h.name);
	if (names.join("|") !== SUB_BLOCKS.join("|")) {
		fail(pr.n, `${pr.title}: sub-blocks are [${names.join(", ")}], expected [${SUB_BLOCKS.join(", ")}]`);
	}
	const block = (name) => heads.find((h) => h.name === name);
	const counts = {};
	for (const h of heads) counts[h.name] = boxes(h.lines).length;
	node.buildBoxes = counts["Build."] ?? 0;

	const depends = block("Depends on.");
	if (depends && depends.rest === "") fail(depends.n, `${pr.title}: Depends on names nothing`);
	if (depends && depends.rest !== "" && !depends.rest.startsWith("None.")) {
		for (const parent of depends.rest.replace(/\.$/, "").split(/, | and /)) {
			const match = parent.match(DEPENDENCY);
			if (!match) {
				fail(depends.n, `${pr.title}: dependency "${parent}" lacks its class, (code), (file), or (order)`);
				continue;
			}
			const [, target, kind] = match;
			if (kind === "code") {
				const parentIndex = idByAlias.get(target.trim());
				if (parentIndex === index) {
					fail(depends.n, `${pr.title}: self-dependency "${parent}"`);
				} else if (parentIndex !== undefined && !node.codeParents.includes(parentIndex)) {
					node.codeParents.push(parentIndex);
				}
			}
		}
	}
	for (const name of ["Files.", "Build.", "You see.", "Verify, unit.", "Merge."]) {
		const b = block(name);
		if (b && boxes(b.lines).length === 0) fail(b.n, `${pr.title}: ${name} has no box`);
	}
	for (const name of ["Verify, unit.", "Verify, live.", "Verify, perf."]) {
		const b = block(name);
		if (b && !b.rest.startsWith(RULE)) fail(b.n, `${pr.title}: ${name} does not open with the rule`);
	}

	const live = block("Verify, live.");
	if (live) {
		if (!LANES.test(live.rest)) fail(live.n, `${pr.title}: Verify, live lacks "Ten lanes on \`<swarm workers model>\` at the PR head" with the model filled in`);
		const lanes = boxes(live.lines).map((b) => ({ ...b, m: b.text.match(/^Lane (\d+)\. /) }));
		const numbers = lanes.filter((b) => b.m).map((b) => Number(b.m[1])).sort((a, b) => a - b);
		if (numbers.join(",") !== "1,2,3,4,5,6,7,8,9,10") fail(live.n, `${pr.title}: lanes are [${numbers.join(",")}], expected 1 to 10`);
		for (const lane of lanes) {
			if (!lane.m) fail(lane.n, `${pr.title}: live box is not a lane`);
			else if (!/Save `[^`]+`/.test(lane.text)) fail(lane.n, `${pr.title}: lane ${lane.m[1]} names no screenshot`);
			else if (!lane.text.includes("Pass when")) fail(lane.n, `${pr.title}: lane ${lane.m[1]} has no pass predicate`);
		}
	}

	const perf = block("Verify, perf.");
	if (perf) {
		const items = boxes(perf.lines).map((b) => b.text.split(" ")[0]);
		if (items.join("|") !== PERF_ITEMS.join("|")) fail(perf.n, `${pr.title}: perf boxes are [${items.join(", ")}], expected [${PERF_ITEMS.join(", ")}]`);
	}

	const gate = block("Review gate.");
	if (gate) {
		const gateBoxes = boxes(gate.lines);
		if (gate.rest.startsWith("None.")) {
			if (gateBoxes.length) fail(gate.n, `${pr.title}: Review gate says None but has boxes`);
		} else {
			const text = gate.lines.map((l) => l.text).join("\n");
			if (gateBoxes.length === 0) fail(gate.n, `${pr.title}: Review gate has no box`);
			for (const word of ["screenshot", "video", "operator"]) {
				if (!text.includes(word)) fail(gate.n, `${pr.title}: Review gate lacks "${word}"`);
			}
		}
	}

	const total = boxes(pr.body).length;
	const cells = SUB_BLOCKS.filter((s) => s !== "Depends on.").map((s) => `${s.replace(/[ ,.]+/g, "-").replace(/-$/, "").toLowerCase()}=${counts[s] ?? 0}`);
	node.reportLine = `${pr.title}  boxes=${total}  __SLACK__  ${cells.join(" ")}`;
}

const dagLines = [];
const dagWarnings = [];
if (nodes.length > 0) {
	const children = nodes.map(() => []);
	const inDegree = nodes.map((node) => node.codeParents.length);
	for (const node of nodes) {
		for (const p of node.codeParents) children[p].push(node.index);
	}
	const queue = [];
	for (let i = 0; i < nodes.length; i++) {
		if (inDegree[i] === 0) queue.push(i);
	}
	const topo = [];
	for (let q = 0; q < queue.length; q++) {
		const u = queue[q];
		topo.push(u);
		for (const v of children[u]) {
			inDegree[v] -= 1;
			if (inDegree[v] === 0) queue.push(v);
		}
	}
	if (topo.length < nodes.length) {
		for (let i = 0; i < nodes.length; i++) {
			if (inDegree[i] > 0) fail(nodes[i].n, `${nodes[i].title}: cycle in (code) dependencies`);
		}
		for (const node of nodes) node.reportLine = node.reportLine.replace("__SLACK__", "slack=?");
	} else {
		const es = new Array(nodes.length).fill(0);
		for (const u of topo) {
			for (const v of children[u]) es[v] = Math.max(es[v], es[u] + 1);
		}
		const span = Math.max(...es) + 1;
		const bl = new Array(nodes.length).fill(1);
		for (let i = topo.length - 1; i >= 0; i--) {
			const u = topo[i];
			for (const v of children[u]) bl[u] = Math.max(bl[u], bl[v] + 1);
		}
		const slack = nodes.map((_, i) => span - (es[i] + bl[i]));
		for (let i = 0; i < nodes.length; i++) {
			nodes[i].reportLine = nodes[i].reportLine.replace("__SLACK__", `slack=${slack[i]}`);
		}
		const criticalPath = [];
		let cur = nodes.findIndex((_, i) => es[i] === 0 && slack[i] === 0);
		while (cur !== -1) {
			criticalPath.push(nodes[cur].id);
			const next = children[cur].find((v) => es[v] === es[cur] + 1 && bl[v] === bl[cur] - 1);
			cur = next ?? -1;
		}
		const avgParallelism = (nodes.length / span).toFixed(2);
		dagLines.push(`dag: prs=${nodes.length}  span=${span}  parallelism=${avgParallelism}  critical_path=[${criticalPath.join(" -> ")}]`);

		for (const node of nodes) {
			if (node.codeParents.length >= 4) {
				dagWarnings.push(`dag warning: ${node.id} has ${node.codeParents.length} (code) parents (fan-in barrier); consider ratchet-first baseline or per-domain gates`);
			}
			for (const v of children[node.index]) {
				const child = nodes[v];
				if (children[node.index].length === 1 && child.codeParents.length === 1 && node.buildBoxes <= 2 && child.buildBoxes <= 2) {
					dagWarnings.push(`dag warning: tiny serial hop ${node.id} -> ${child.id}; consider coalescing into one Domain Cell PR`);
				}
			}
		}
		if (nodes.length >= 6 && span >= 3) {
			const startWidth = es.filter((d) => d === 0).length;
			const tailWidth = es.filter((d) => d === span - 1).length;
			if (startWidth <= 2) {
				dagWarnings.push(`dag warning: ramp-up width is ${startWidth}/${nodes.length} at depth 0; extract a contract-stub PR or promote independent roots`);
			}
			if (tailWidth <= 2) {
				dagWarnings.push(`dag warning: tail width is ${tailWidth}/${nodes.length} at depth ${span - 1}; schedule slack=0 first, hold slack>0 PRs for gap-filling, or overlap next epic at tail`);
			}
		}
	}
}

if (closeIndex !== -1) {
	const tail = sections.slice(closeIndex + 1);
	for (const s of tail) {
		if (!s.title.startsWith("Appendix")) fail(s.n, `"## ${s.title}" after Close the program is not an appendix`);
	}
	if (!tail.some((s) => s.title.includes("Prototype evidence"))) fail(close.n, 'no "## Appendix ... Prototype evidence" section');
}

for (const node of nodes) console.log(node.reportLine);
for (const line of dagLines) console.log(line);
for (const line of dagWarnings) console.log(line);
console.log(`${prSections.length} PR sections, ${problems.length} problems`);
for (const p of problems) console.error(p);
process.exit(problems.length ? 1 : 0);
