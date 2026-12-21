# Issue tracker: GitHub

Issues and PRDs live as GitHub issues. Use the `gh` CLI for every
operation; the local `gh` auth is the source of truth.

From #460 to December 2026 new issues went to Capy's tracker. Its open issues moved here, and
each one's body ends `Moved from Capy LEO-N (state: <state>)`. A `LEO-N` anywhere else names a
closed Capy issue, which is history only: link a GitHub issue, never a `LEO-N`.

## Conventions

- **Create**: `gh issue create --title "..." --body-file <file>`. Write multi-line
  bodies to a file and pass it with `--body-file`, so the text never reaches the
  shell. Use `--parent <PRD>` to make an issue a native sub-issue.
- **Read**: `gh issue view <n>` for the body, then `gh issue view <n> --comments`. For a
  closed issue also read `stateReason`: `gh issue view <n> --json number,title,state,stateReason,closedAt,comments`.
- **A PRD's open sub-issues**:
  `gh issue view <PRD> --json subIssues --jq '.subIssues.nodes[] | select(.state == "OPEN") | .number'`.
- **An issue's open blockers**:
  `gh issue view <n> --json blockedBy --jq '[.blockedBy.nodes[] | select(.state == "OPEN") | .number]'`.
  `blockedBy` and `subIssues` are objects, `{nodes, totalCount}`, so a query reads `.nodes[]`.
- **Find**: `gh issue list --state all --search "<words>"`; add `in:body` or `in:comments` to
  search beyond titles.
- **Comment**: `gh issue comment <n> --body-file <file>`. A comment opens with the agent note
  of the `pr` skill.
- **Labels**: `gh issue edit <n> --add-label "..."` and `--remove-label "..."`.
- **Start**, for a single issue and for a PRD alike: `gh issue edit <n> --add-assignee @me`.
  Read `gh issue view <n> --json assignees,labels` first: an issue that already has an assignee
  is taken, by another session or as Leo's hands-on work, so stop and say so. A session that
  stops without finishing removes itself (`--remove-assignee @me`) and leaves a comment saying
  where the work stands.
- **Open the PR**: its body ends with the issue's closing line ([Closing an issue](#closing-an-issue)),
  which links the PR on the issue. Leave the assignee on: the merge closes the issue.
- **Close**: see [Closing an issue](#closing-an-issue).

Infer nothing from the title alone. Reading the body and its comments is the
first step of any issue work.

## Labels

The label set, triage and the queue are shared: `~/.agents/workflow/labels/README.md`.
**Triaged means ready.** A triaged issue (one `priority:*`, at least one type) without
`question` is ready for an agent; a decision Leo owes adds `question`; hands-on work is assigned
to Leo, not labelled. This project has no extra labels, so it has no `.github/labels.json`.
`pnpm check:labels` fails CI when a workflow, a script or a doc in this directory names a label
outside the set in a `--label` flag or a `priority:` or `source:` name
([scripts.md](../operations/scripts.md)), so write label commands in full.

`priority:urgent` is usually empty: it is for appointments that are lost, double-booked or
shown at the wrong time, patient data that leaks across organizations or reaches someone it
should not, and anything that stops a clinic from running its day.

A race is weighed as the `implement` skill's step 2 says, with the actors from
[review.md](review.md#hotspots). The usual recommendations here, which a measured frequency
or the fix's cost overrides:

- silent: an overlap that slips past the exclusion constraints, an appointment lost, or patient
  data reaching another organization: `priority:next`, and `priority:urgent` once a clinic is live;
- loud (a refusal or an error the receptionist retries) with nothing lost: `priority:later` at
  most;
- a window that needs one person in two places at once, or opens a few times a year:
  `priority:parked` with what would widen it, or closed as not planned when the fix costs more
  than the hits.

## Closing an issue

Closing means a decision was made. It does not mean code changed.

| Outcome             | How to close                                                     | Closing comment                                  |
| ------------------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| **Built**           | A merged PR whose body says `Closes #N`, or `--reason completed` | none needed: the merged PR is the evidence       |
| **Deferred**        | `--reason "not planned"`                                         | **required**: `Closure: deferred to #<number>`   |
| **Decided against** | `--reason "not planned"`                                         | **required**: `Closure: decided against — <why>` |
| **Out of scope**    | `--reason "not planned"`                                         | **required**: `Closure: out of scope — <why>`    |
| **Duplicate**       | `--duplicate-of <number>`                                        | none needed: GitHub records the link             |

The PR body's closing line is `Closes #N`, one line per issue, and GitHub closes each issue it
names when the PR merges into `main`. A PRD PR's body carries one for each sub-issue, on its
checkbox (`- [ ] Closes #N <title>`), and one for the PRD; closing the PRD closes none of its
sub-issues. A line for an issue in another repo is `Closes leomontigatti/<repo>#N`.

"Built" means the change is on `main`. A deferral names its follow-up issue, which
must exist before the close, and re-points anything blocked on this issue at the
follow-up with `gh issue edit <dependent> --add-blocked-by <follow-up>`: GitHub
counts a closed blocker as cleared.

Do not infer from `CLOSED` that anything was built. Check the code or the closing
discussion before repeating the claim anywhere durable.

## Ticket operations

The `to-spec` and `to-tickets` skills use this section.

- **The PRD** is an issue: `gh issue create --title "..." --body-file <file> --label priority:<p> --label <type>`,
  with the body from the `to-spec` template.
- **Tickets** are native sub-issues of the PRD, flat, created in the order they
  will be implemented: `gh issue create --parent <PRD> ...`, each with the PRD's
  priority and type ([Labels](#labels)). Check first that the PRD has no sub-issues yet
  (`gh issue view <PRD> --json subIssues --jq '.subIssues.totalCount'` is `0`), and publish no slice before the user
  approves the slicing.
- **Blocking** is GitHub's native relation: `gh issue edit <ticket> --add-blocked-by <other>`.
  A "Blocked by #N" line in the body is for the reader; it does not block anything.
- **Two slices that each add a migration** get a blocking edge between them. Run in
  parallel, they would take the same migration number.
- **Test seams**: each ticket has a `## Test seams` section after its acceptance
  criteria, taken from the PRD's Testing Decisions ([PRD workflow](#prd-workflow)).
- **Do not close or edit the PRD** from a ticket session; the PRD PR closes it on merge.

## PRD workflow

- The PRD is filed per [Ticket operations](#ticket-operations).
- **Testing Decisions names the test seams**: the public interfaces the behaviour is
  tested through (a server function, a route's loader or action, a pure module). The
  `tdd` skill tests only at seams agreed up front, and this is the point where a
  human agrees them.
- Labels: one `priority:*` and at least one type label ([Labels](#labels)). Ask the
  priority together with the seams when the conversation has not settled it. No other
  triage state is needed.
