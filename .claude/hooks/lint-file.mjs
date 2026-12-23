// PostToolUse hook for Edit, Write and MultiEdit: lints the one file that changed, so problems
// are fixed as they appear. Exit 2 shows the lint errors to Claude; the edit itself stays.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;

let file = "";
try {
  const ti = JSON.parse(input)?.tool_input ?? {};
  file = ti.file_path ?? "";
} catch {
  process.exit(0);
}
if (!/\.(ts|tsx|js|jsx|mjs)$/.test(file)) process.exit(0);

// Only files that exist inside the project are linted; ESLint reports anything else as a problem.
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const full = path.resolve(root, file);
const rel = path.relative(root, full);
if (rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(full)) process.exit(0);

try {
  execFileSync("npx", ["--no-install", "eslint", "--max-warnings=0", "--no-warn-ignored", full], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    timeout: 60000,
  });
} catch (e) {
  const out = `${e.stdout ?? ""}${e.stderr ?? ""}`.trim();
  if (out && !/could not determine executable|command not found/i.test(out)) {
    console.error(`Lint problems in ${file}:\n${out}`);
    process.exit(2);
  }
}
process.exit(0);
