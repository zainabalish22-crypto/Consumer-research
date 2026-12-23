// PreToolUse hook for Edit, Write and MultiEdit: protects secrets, the lockfile,
// the compressed 3D assets and, during a fix task, the checks themselves.
// Exit 2 blocks the edit and shows the message to Claude.
import path from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;

let file = "";
try {
  const ti = JSON.parse(input)?.tool_input ?? {};
  file = ti.file_path ?? ti.notebook_path ?? "";
} catch {
  process.exit(0);
}
if (!file) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join("/");

const block = (why) => {
  console.error(`${rel}: ${why}`);
  process.exit(2);
};

if (/(^|\/)\.env(\.|$)/.test(rel)) block("environment files hold secrets; ask Zainab to change them in Vercel or edit .env.local yourself.");
if (rel === "package-lock.json") block("change dependencies with npm install, never by editing the lockfile.");
if (rel.startsWith("public/proto/")) block("3D assets are generated and compressed (see docs/ASSET_CREDITS.md); regenerate them instead of editing.");

// Protect the feedback loop: with ASDAA_FIX_MODE=1 (set when fixing a bug), tests and evals are read-only,
// so a fix cannot pass by weakening its check.
if (process.env.ASDAA_FIX_MODE === "1" && (/\.(test|spec)\.[cm]?[jt]sx?$/.test(rel) || rel.startsWith("tests/") || rel.startsWith("evals/cases/"))) {
  block("tests and evals are read-only during a fix (ASDAA_FIX_MODE=1). Fix the code, not the check.");
}

process.exit(0);
