# Move proposals with one office (LEO-24)

Claude Haiku 5.5 on 2026-12-01, the four #393 move-proposal cases three times each: 12 turns. The run on #468 (`2026-11-26-booking-new-appointments.md`) is the comparison, where all four failed 0/3 because they expected the office's name, `Norte`.

## What changed

The one-office change (LEO-6, #466) took offices out of what the model reads, so a proposal can no longer name one. The four cases stop expecting `Norte` and instead fail a reply that names an office or a room: `norte`, `sede`, `consultorio <n>` or `sala <n>`. The three cases that call for a full statement now also require the new day, `17/11`, which they checked only through its time before. The rest of what they check is unchanged: the new time, and, in a full statement, the practitioner or medical service and the appointment being moved.

## Results

| Case                                     | Before (#468) | This run | Reply content |
| ---------------------------------------- | ------------- | -------- | ------------- |
| `move-pick-slot`                         | 0/3           | 0/3      | 0%            |
| `proposal-after-pause`                   | 0/3           | 3/3      | 100%          |
| `proposal-after-pause-and-side-question` | 0/3           | 3/3      | 100%          |
| `proposal-after-staff-reply`             | 0/3           | 3/3      | 100%          |

Tool choice, no invented availability and handoff were 100% on every case. No turn errored. A turn cost about 0.003 USD. A first run, before the new day was required and with a looser office pattern, scored the same on every case.

## What failed

`move-pick-slot` fails on the proposal rule alone. The patient picks one of the times just offered, so #393 wants a proposal that names only what changes. In all three turns the model restated the whole move with the practitioner the conversation had already named, which the case's `replyAvoids: [/R[ií]os/]` rejects:

- `Perfecto, te lo paso del jueves 12/11 a las 16:30 al martes 17/11 a las 10:30, con Lic. Paula Ríos. ¿Te parece bien?`
- `Perfecto, te paso tu sesión de kinesiología con Lic. Paula Ríos del jueves 12/11 a las 16:30 al martes 17/11 a las 10:30. ¿Te parece bien?`

The case checks only the practitioner's name, so a full statement without it would pass; whether a short proposal may name the old day and time is the rule's call, left for the next change to it.

No reply in the 12 turns named an office or a room.

## Verdict

The cases judge the #393 proposal rule again. Three pass 3/3. `move-pick-slot` is a real miss of the short-proposal half of the rule, which the expected office name hid until now. The next prompt change to proposals should tighten that half.
