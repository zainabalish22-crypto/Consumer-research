// PreToolUse hook for Bash: blocks pushes to main, force pushes, merging pull requests and production deploys.
// Exit 2 blocks the command and shows the message to Claude.
import { execSync } from "node:child_process";

let input = "";
for await (const chunk of process.stdin) input += chunk;

let cmd = "";
try {
  cmd = JSON.parse(input)?.tool_input?.command ?? "";
} catch {
  process.exit(0);
}

const block = (why) => {
  console.error(why);
  process.exit(2);
};

const currentBranch = () => {
  try {
    return execSync("git rev-parse --abbrev-ref HEAD", { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

for (const part of cmd.split(/&&|\|\||;|\n/)) {
  const c = part.trim();
  if (/^gh\s+pr\s+((-R|--repo)[\s=]\S+\s+)?merge\b/.test(c) || /^gh\s+api\b.*\/pulls\/\d+\/merge\b/.test(c)) {
    block("Merging pull requests is blocked here. Husain reviews and merges on GitHub.");
  }
  if (!/^git\s+push\b/.test(c)) continue;
  if (/\s(--force|-f|--force-with-lease)\b/.test(c)) {
    block("Force pushes are blocked. Push a new commit instead.");
  }
  if (/(\s|:)(main|master)(\s|$)/.test(c)) {
    block("Pushing to main is blocked: every push to main deploys the live site. Push your branch, open a pull request, and merge it on GitHub after review.");
  }
  if (/^git\s+push\s*(-u\s+origin\s*)?$/.test(c) && ["main", "master"].includes(currentBranch())) {
    block("You are on main. Create a branch (git switch -c <name>) and push that instead.");
  }
}

if (/\bvercel\b[^\n]*(--prod\b|\bpromote\b)/.test(cmd)) {
  block("Production deploys are blocked here. Production updates only when a reviewed pull request is merged into main on GitHub.");
}

process.exit(0);
