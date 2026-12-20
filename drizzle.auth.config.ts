import { defineConfig } from "drizzle-kit";

// Better Auth's schema in the `AUTH_DB` D1 database (`src/server/auth.ts`).
// `pnpm auth:generate` writes the SQL; `cf d1 migrations apply` applies it
// (`pnpm auth:migrate`, docs/operations/local-development.md).
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/server/auth-schema.ts",
  out: "./src/server/auth-migrations",
});
