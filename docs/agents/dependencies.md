# This project's dependencies

What [dependency-updates.md](./dependency-updates.md), the procedure every project on stack shares,
leaves to this one. The whole-tree validation here also runs `pnpm check:verification-paths`.

## Kept for the owner

- **Client data**: `@tanstack/react-form`, `@tanstack/react-table`.
- **Dates**: `date-fns`, `@date-fns/tz`.
- **The UI**: `shadcn`, `@shadcn/react`.
- **The assistant**: `@tanstack/ai` and every `@tanstack/ai-*` package
  ([ADR-0006](../adr/0006-patient-assistant-on-whatsapp.md)).
