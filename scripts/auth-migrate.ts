import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { authDatabaseId } from "../cloudflare.config.ts";

// `pnpm auth:migrate`: applies Better Auth's migrations (`src/server/auth-migrations`)
// to the local `AUTH_DB`, found by the id `cloudflare.config.ts` gives it, since
// `cf d1` takes no binding name. Further arguments go to `cf d1 migrations apply`
// (the browser suite passes `--persist-to`).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

execFileSync(
  path.join(root, "node_modules/.bin/cf"),
  [
    "d1",
    "migrations",
    "apply",
    authDatabaseId,
    "--local",
    "--dir",
    "src/server/auth-migrations",
    ...process.argv.slice(2),
  ],
  { cwd: root, stdio: "inherit" },
);
