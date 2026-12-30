// Stops private details from being shared: npm run check:private
// Runs before every commit and push once this is set:
//   git config core.hooksPath .githooks
//
// It looks for keys, addresses and bank files, and for your own words, listed
// one per line in a file kept outside this folder. It prints where a problem
// is, never the private text itself.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const WORDS = process.env.PRIVATE_WORDS_FILE ?? join(homedir(), ".config/shared-finance-dashboard/private-words");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1e9 });

const problems: string[] = [];
if (process.argv.includes("--strict") && !existsSync(WORDS)) problems.push(`Your list of private words is missing: ${WORDS}`);
const words = existsSync(WORDS)
  ? readFileSync(WORDS, "utf8").split("\n").map((w) => w.trim()).filter((w) => w.length > 2) : [];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const rules: [string, RegExp][] = [
  ["an email address", /\w[\w.+-]*@(?!(?:[\w-]+\.)*example\.com\b|localhost\b|127\.0\.0\.1|users\.noreply\.github\.com|anthropic\.com\b)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i],
  ["a folder on someone's computer", /\/(?:Users|home)\/\w+/],
  ["a database address with a password", /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@]+@/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["a Google sign-in key", /GOCSPX-[\w-]{10,}|\d{8,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com/],
  ["an access token", /\b(?:gh[pousr]_|github_pat_|vercel_|sk-)[A-Za-z0-9_]{16,}/],
  ["a filled-in secret", /^(?:DATA_KEY|INDEX_KEY|BETTER_AUTH_SECRET|GOOGLE_CLIENT_SECRET|SIMPLEFIN_CONNECTIONS)=\S+/m],
];
if (words.length) {
  rules.push(["one of your private words", new RegExp(`(?<![A-Za-z])(?:${words.map(escape).join("|")})(?![A-Za-z])`, "i")]);
}

const banned = /(?:^|\/)\.env(?!\.example$)|\.(?:csv|db|sqlite3?|pem|key|dump)$|(?:^|\/)(?:data|backups)\//i;
const check = (where: string, text: string) => {
  for (const [name, rule] of rules) {
    const found = rule.exec(text);
    if (found) problems.push(`${where}:${text.slice(0, found.index).split("\n").length} contains ${name}`);
  }
};

const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean);
for (const file of files) {
  if (banned.test(file)) problems.push(`${file} is a kind of file that must not be shared`);
  if (!existsSync(file)) continue;
  const content = readFileSync(file);
  // Lock files list other projects' addresses, and pictures aren't text
  if (/(?:package-lock\.json|uv\.lock)$/.test(file) || content.includes(0)) continue;
  check(file, content.toString("utf8"));
}

// Everything ever saved is shared too, not only the latest version
const saved = existsSync(".git") && git("rev-list", "--all", "--count").trim() !== "0";
if (saved) {
  for (const email of new Set(git("log", "--all", "--format=%ae%n%ce").split("\n").filter(Boolean))) {
    if (!/@users\.noreply\.github\.com$|^noreply@github\.com$/.test(email)) problems.push("A commit shows an email address that isn't GitHub's private one");
  }
  const history = git("log", "--all", "-p", "--format=%B", "--", ".", ":!package-lock.json", ":!tools/uv.lock");
  check("Earlier versions", history);
  for (const file of new Set(git("log", "--all", "--name-only", "--format=").split("\n").filter(Boolean))) {
    if (banned.test(file)) problems.push(`An earlier version includes ${file}`);
  }
}

if (problems.length) {
  console.error(`Not safe to share yet:\n${[...new Set(problems)].map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Nothing private found in ${files.length} files${saved ? " or their history" : ""} (${words.length} private words checked)`);
