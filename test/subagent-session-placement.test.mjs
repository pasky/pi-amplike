/**
 * Regression test for where subagent transcripts are persisted.
 *
 * Privacy-sensitive: a parent session living in a custom sessionDir (e.g. a
 * project-local one for a private repo) must NOT have its subagent transcripts
 * leak into the global ~/.pi/agent/sessions/ — they go next to the parent file.
 * An in-memory parent (`--no-session`) gets in-memory children.
 *
 * Run: node test/subagent-session-placement.test.mjs   (also wired into npm test)
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createJiti } from "@mariozechner/jiti";

const jiti = createJiti(import.meta.url);
const { createSubagentSessionManager } = await jiti.import("../extensions/lib/subagent-core.ts");

let failures = 0;
const eq = (name, got, want) => {
	const ok = JSON.stringify(got) === JSON.stringify(want);
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`}`);
	if (!ok) failures++;
};

// A session file is only flushed once it contains an assistant message.
const converse = (sm) => {
	sm.appendMessage({ role: "user", content: [{ type: "text", text: "hi" }], timestamp: Date.now() });
	sm.appendMessage({
		role: "assistant",
		content: [{ type: "text", text: "hello" }],
		api: "x", provider: "x", model: "x",
		usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
		stopReason: "stop",
		timestamp: Date.now(),
	});
};

const root = mkdtempSync(join(tmpdir(), "amplike-subagent-sessions-"));
try {
	// --- file-backed parent in a custom dir -> child persisted beside it -----
	const parentFile = join(root, "private-project-sessions", "2026-01-01T00-00-00-000Z_parent.jsonl");
	const child = createSubagentSessionManager("/some/cwd", parentFile);
	converse(child);
	const childFile = child.getSessionFile();
	eq("child file lives next to parent", childFile && dirname(childFile), dirname(parentFile));
	eq("child file is flushed to disk", !!childFile && existsSync(childFile), true);
	const header = childFile && existsSync(childFile) ? JSON.parse(readFileSync(childFile, "utf8").split("\n")[0]) : null;
	eq("child header links parent", header?.parentSession, parentFile);

	// --- in-memory parent -> in-memory child (no session file anywhere) -----
	const mem = createSubagentSessionManager("/some/cwd", undefined);
	converse(mem);
	eq("no parent file -> child not persisted", mem.getSessionFile(), undefined);
} finally {
	rmSync(root, { recursive: true });
}

if (failures) {
	console.error(`\n${failures} failure(s)`);
	process.exit(1);
}
console.log("\nall passed");
