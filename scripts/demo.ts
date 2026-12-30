// Opens the site with an invented couple's accounts: npm run demo
// Needs no database, sign-in or settings.
import { spawn } from "node:child_process";

const env: NodeJS.ProcessEnv = { ...process.env, PUBLIC_DEMO: "1", DATABASE_URL: "" };
const site = spawn("npx", ["next", "dev", "--hostname", "127.0.0.1", "--port", "3400"], { env, stdio: "inherit" });
site.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGTERM", () => site.kill("SIGTERM"));
