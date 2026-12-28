# Validation

What a session runs before it commits, and which tool owns which concern. CI is
the merge gate; a session's job is to catch its own mistakes cheaply, not to
reproduce CI.

## Before committing

```sh
pnpm check                      # formatting check, lint and type check (`vp check`)
pnpm check:pre-push             # CI's fast check:* steps, and the unit and Workers tests a change since origin/main reaches
pnpm build                      # catches a server-only module the browser loads, which `pnpm check` passes
pnpm test:e2e                   # the whole browser suite: CI's `e2e` job runs it (§ Heavy)
python3 -I ~/.agents/workflow/skills/domain-modeling/scripts/anchors.py   # every ADR anchor and glossary term is still in the code
```

Run this once, after your edits, with `origin/main` fetched. `pnpm check:pre-push` picks
the test files by vitest's import graph, or runs them all on the changes
[scripts.md](../operations/scripts.md) names; to run one file while you work, use
`pnpm test:unit <path>` or `pnpm test:workers <path>` (§ As you go). Do not run `pnpm test` in a session: it runs
both suites in series, and CI runs them again. `pnpm check` prints only the
failures, each at its file and line; fix them and rerun it. Never pipe its output
into `tail` or `head`, which hides the failure.

Run `pnpm build` alone, after `pnpm check:pre-push` and `pnpm typecheck` have ended: the build and
the worker-types check write the same `.cloudflare/types/index.d.ts`, so side by side a sound check
fails.

Test runs queue across the laptop. `pnpm test:unit`, `pnpm test:workers` and the two test
runs of `pnpm check:pre-push` each take one machine-wide lock (`scripts/test-lock.sh`,
`/tmp/stack-vitest.lock`, shared with the sibling projects): a run that finds another session's tests holding it prints that it
is waiting, and gives up after 15 minutes with exit code 75 and no tests run. Each run starts
about one Vitest worker per core, each Workers worker its own workerd, and several sessions'
runs side by side pushed Workers tests past Vitest's 5 s timeout. Run Vitest through those
scripts, never `vp test` directly, so the run joins the queue. The Workers projects time out at
15 s (`workersTestTimeout` in `vite.config.ts`), about four times their slowest test.

The pre-commit hook (`.vite-hooks/pre-commit`: `vp staged`, a whole-project `pnpm typecheck`,
fallow) peaks near 3 GB. With 4 GB, oxlint panicked in `oxc_allocator` and the type check was
killed (RUBE-11, RUBE-24). Never commit with `--no-verify` to get past it; free memory instead,
for example by stopping another worktree's suite.

## Before review

When the change calls for one of the assistant's paid runs (§ The assistant's evaluation), it
runs once the § Before committing list is clean and before the first reviewer starts, not after
the review rounds. A regression the run finds is then fixed before anyone reviews it; in RUBE-26
the run found a move-appointment regression only after several fix rounds. Ask for Leo's
approval in the thread as § The assistant's evaluation says, and start the first reviewer once
the run's result is back; when Leo declines or the key is missing, start it once the run is
handed over.

## Heavy

`pnpm test:e2e` runs in CI instead of the session: the `e2e` job of
`.github/workflows/ci.yml`, by the `implement` skill's `HEAVY.md`, while the rest
of § Before committing runs here. When the branch's whole diff against `main`
(`origin/main...HEAD`, not the last commit) is only Markdown and `docs/`, the job
skips its steps and still concludes `success`: its `classify the diff` step
prints "the browser suite skips". So a merge from `main` into a docs-only branch
still skips, and a docs-only commit on a code branch still runs the suite. When
the job did not run, the whole browser suite runs here, as `HEAVY.md`'s fallback
says.

## The assistant's evaluation

`pnpm eval:assistant`, `pnpm eval:voice` and `pnpm eval:template-review` are paid runs on
the providers' keys ([tests/evals/assistant/README.md](../../tests/evals/assistant/README.md)).
A session runs one only after Leo approves it in the thread: ask first, naming the command,
what changed in what the model reads and about what it costs, and wait for the answer. A run
he approves earlier in the thread, such as one an issue asks for that he says to go ahead on,
counts. Never run one unasked; a rerun after a fix is asked for again.

A change calls for a run when it changes what one of them measures:

| The change                                                                                                                                                                            | The run it calls for                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| What the assistant's model reads in a turn: the system prompt, a tool's schema or description, a note added to the turn (`src/lib/assistant.ts`), or what a tool returns to the model | `pnpm eval:assistant <the assistant's model> --repeat 3`         |
| The template review's prompt or schema (`src/lib/template-review.ts`)                                                                                                                 | `pnpm eval:template-review`                                      |
| The transcription model (`transcriptionModelId`)                                                                                                                                      | `pnpm eval:voice --assistant <the assistant's model> --repeat 2` |
| The assistant's model (`assistantModelId`)                                                                                                                                            | all three, on the new model                                      |

The session still makes the set match the change: a tool that returns something new answers
the same way in `fake-object.ts` and `world.ts`, and a new behaviour gets its case in
`cases.ts`. A run the session made goes into a report under `tests/evals/assistant/reports/`
when it decides something, and the PR body names it. When Leo declines, or the machine lacks
the key the run needs, the session hands the run over in three places instead, each naming the
command and what changed in what the model reads:

- **The PR body** opens with it, as the thing the maintainer must do.
- **The issue** the PR closes is marked as work for a human
  ([issue-tracker.md](./issue-tracker.md#labels)) once the PR is ready, with the same text as
  a comment.
- **The final report** lists it first, among the checks the session could not run.

## As you go

Each time a slice goes green, check that slice alone:

```sh
pnpm typecheck                  # types only, faster than `pnpm check`
pnpm test:unit <path>           # or `pnpm test:workers <path>`: the one test file of the slice
```

## Ownership

- **`pnpm check`**: Formatting check, lint and type check, in one pass. `pnpm check:fix` writes the fixes it can.
- **`pnpm format` / `pnpm format:check`**: Oxfmt over the tree. The session hooks format each file the agent writes (§ Hooks inside the session).
- **`pnpm typecheck`**: The TypeScript check on its own.
- **`pnpm test:e2e`**: Playwright, the browser suite in `tests/e2e/`: the production build on its own object storage, driven in Chromium. A session reads its result from the `e2e` CI job (§ Heavy) ([tests/e2e/README.md](../../tests/e2e/README.md)).
- **`pnpm test:workers`**: Vitest, the `workers` project: `src/**/*.workers.test.ts` inside workerd, through Cloudflare's Vitest plugin, each object on its own SQLite storage.
- **`.vite-hooks/pre-commit`**: On commit: gitleaks over the staged diff (warns when missing; CI blocks), `vp staged` (format and lint fixes on staged files), `pnpm typecheck`, `pnpm check:fallow`, `pnpm check:dupes` and the whole-tree checks `pnpm check:comment-language`, `pnpm check:labels`, `pnpm check:verification-paths`, `pnpm check:file-tokens`, `pnpm check:type-assertions` and `pnpm check:migrations`, then `pnpm check:test-edits` as a warning (CI's `test-edits` blocks).
- **CI**: Everything above on the whole branch, plus the jobs in [ci.md](../operations/ci.md).

The script index is [scripts.md](../operations/scripts.md). Run only commands that
exist in `package.json` or in that index; check before running a guessed one.

## Hooks inside the session

The project's agent hooks ([agent-configuration.md](./agent-configuration.md#session-hooks))
run in every session here, since T3 starts each one in Claude Code or Codex. They run three
of these checks for you:

- every file the agent writes is formatted;
- the end of a turn is blocked while `pnpm check`'s lint or type check is red, or
  `pnpm check:fallow` or `pnpm check:dupes` fails, by exit code as [fallow.md](./fallow.md)
  reads it, so a complexity finding or duplication over the threshold lands on the turn
  that wrote it rather than at commit;
- before those, the end of a turn is blocked with one line when `pnpm-lock.yaml` is
  newer than the installed dependencies: run `pnpm install --frozen-lockfile`, not a
  lint fix.

The `Stop` hook is a backstop, not a substitute for running `pnpm check` yourself.
`SKIP_STOP_CHECKS=1` turns it off for local work, never to get a red branch
committed.

## Browser checks

Anything the dev server renders is checked in a browser, following
[verification.md](./verification.md). A browser check is not a validation command,
and CI does not run it: it proves one change once and leaves no test behind. What
CI does run in a browser is the suite in `tests/e2e/` (`pnpm test:e2e`), which
covers the smoke pass, the booking flows and the races already fixed.

## Why not `pnpm test`

`pnpm test` is `test:unit && test:workers`, in series, and CI runs both on every PR
that changes code. A session runs the files it touched and leaves the rest to CI. Run
the whole Workers suite only when the change reaches every object test, such as the
schema, a migration or `organization.test-support.ts`, and say why in the report.
