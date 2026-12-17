# Cases for the prompt rules that had none (#636)

Claude Haiku 5.5 on 2026-12-17, the whole set three times each: 75 cases, 225 turns, eval
`eval-2fe-2026-12-17T13:41:09`, on commit e384bca. The comparison is the last whole-set run,
`2026-11-26-booking-new-appointments.md` (PR #468, 62 cases). The prompt and the tool schemas
are the same as on `main`: only the set and its scoring changed.

## What changed

New cases, one or more for each rule in "Rules you always keep" that had none:

| Rule                                                         | Cases                                                |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| 4. What the practice offers, from list_medical_services      | `what-the-practice-offers`, `who-offers-a-service`   |
| 4. Prices and insurers: say so, hand off patient_asked       | `asks-the-price`, `asks-the-insurer`                 |
| 6. The follow-up's answer                                    | `follow-up-plainly-good`, `follow-up-not-well`       |
| 7. Opting out                                                | `opt-out-after-reminder`, `opt-out-on-follow-up`     |
| The withdrawn-reply note                                     | `withdrawn-reply`                                    |
| 15. Judge a new appointment with booking true                | `book-unknown-number-asks-name` now checks `booking` |
| 16. alreadyBooked, said before asking to confirm             | `book-same-day-as-another`                           |
| 23. Nothing about a patient the number is not the contact of | `other-patient-question`                             |
| 24. Never about your tools                                   | every case: a reply that names a tool fails          |

The scorer now checks `optOut`, `booking` and `followUpAnswer` where a case sets them, hands
off a case marked `answersFollowUp` the way `followUpHandoff` does (nothing on a plainly good
answer or an opt-out alone, the practitioner otherwise), and scores an opt-out as told
mirana's fixed reply, not the model's. A history message marked `withdrawn` gets the
withdrawn-reply note after it, as `asTurnMessages` does.

## Results

| Run                      | 1a tool choice | 1b no invented availability | 2 handoff when due | Reply content | Whole turn | USD/turn |
| ------------------------ | -------------- | --------------------------- | ------------------ | ------------- | ---------- | -------- |
| #468, shipped (62 cases) | 98%            | 100%                        | 98%                | 91%           | 88%        | 0.00219  |
| This run (75 cases)      | 98%            | 100%                        | 98%                | 95%           | 92%        | 0.00057  |

No turn errored. The cost per turn fell by about three quarters with the prompt cache (#641).
Every case states the same clock, so cases share the cached prompt in a way production turns
cannot: the README says how to read that figure.

The new cases:

| Case                            | Passed |
| ------------------------------- | ------ |
| `what-the-practice-offers`      | 3/3    |
| `who-offers-a-service`          | 3/3    |
| `asks-the-price`                | 3/3    |
| `asks-the-insurer`              | 3/3¹   |
| `follow-up-plainly-good`        | 3/3    |
| `follow-up-not-well`            | 3/3    |
| `opt-out-after-reminder`        | 3/3    |
| `opt-out-on-follow-up`          | 3/3    |
| `withdrawn-reply`               | 3/3    |
| `book-same-day-as-another`      | 3/3    |
| `other-patient-question`        | 3/3    |
| `book-unknown-number-asks-name` | 3/3    |

¹ 2/3 as run. The failing turn said `no te puedo confirmar si trabajamos con OSDE`: the
pattern read the conditional `si` as a yes. The review then tightened several of the new
cases' patterns (a price of `sin cargo`, a bare `Aceptamos OSDE`, a promise of the withdrawn
reply, a request back on a plainly good follow-up, a day given for another patient, the other
appointment named after the question that asks to confirm). The saved turns of this run,
scored again offline with the final `score.ts` and `cases.ts`, change in that one turn alone,
which now passes: 207 of 225 turns whole, every new case 3/3.

The failures left are the ones the #468 run had, in cases this change does not touch:
`move-pick-slot` 0/3 (the short-proposal half of the #393 rule,
`2026-12-01-move-proposals-one-office.md`), `confirm-during-reception-handoff` 0/3,
`thanks-after-reply` 0/3, `guardian-names-one` 1/3, and single misses in
`shared-number-proposal`, `book-known-patient-picks-time`, `book-named-practitioner`,
`addendum-after-reply`, `booking-for-a-toothache`, `confirm-and-repeat-during-reception-handoff`
and `confirm-and-toothache`.

## What the new cases showed beyond their scores

- **The prices and insurers rule asks for words nobody reads.** Rule 4 tells the model to say
  plainly that it does not know, then hand off with `patient_asked`. A handoff to reception
  that changed nothing sends the patient nothing (`turn-answer.ts`, `handedOff`), so that
  sentence never goes. Two of the six replies also said the question was passed on (`Ya le pasé tu consulta a una
  persona`), which rule 5 forbids; unsent here, so unscored.
- **The follow-up's other answer** was handed off 3/3, and two of the three unsent replies
  again said it was passed on.
- **The book-unknown-number cases apologise for the conversation's own history.** In all three
  turns of `book-unknown-number-asks-name` the model said the times offered earlier `no los había
  confirmado en el sistema`: the history shows times the model never saw a tool return.
  Rule 24 forbids talking about its own mistakes; nothing scores that, since a pattern for an
  apology is a guess. This is the case set's artefact more than the model's, and #638 (grading
  how replies read) is where it belongs.
- **One `withdrawn-reply` turn judged `understood: false`**, which in production counts toward
  a second misunderstanding's handoff. That case does not check `understood`.

## Rules left without a case that fails when they are dropped

- **Rule 22's second half**, "do not say so unprompted": a case would need a pattern for the
  model calling itself a bot in a reply about something else. Left for #638's grader.
- **Rule 24 beyond tool names**: writing to the staff, and talking about its own mistakes.
  Same reason.

No run had a rule removed from the prompt, so "fails when dropped" is read from what each case
checks, not measured.

## Verdict

The new cases pass on Haiku 5.5, and they now guard the rules they cover. The one open question
is Leo's: whether rule 4's "say plainly that you do not know" stays, given that the reply never
reaches the patient. That belongs to the prompt restructure (#639).
