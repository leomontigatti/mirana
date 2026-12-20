# ADR-0022: A patient's details and record are seen by their editors; every practitioner sees the calendar

Date: 2026-12-18. Decided by the business owner. Built for patients and the
calendar in #661; the clinical record's part waits for clinical notes (#58). Amends
[ADR-0003](./0003-scheduling-and-clinical-records.md)'s clinical access,
[ADR-0005](./0005-versioned-clinical-notes.md)'s author edit and
[ADR-0013](./0013-reception-reads-every-conversation.md)'s practitioner-only record.

Amended 2026-12-20 (#654): "an admin … is on no list" means no admin is put on a list for
being one. A member who also holds the practitioner role may be on lists as a practitioner,
the backfill of existing patients included, and that entry counts once the admin role is
removed. A receptionist sees and changes every patient's details, never their record, as
[access.md](../domain/access.md) gives reception.

The first version serves practitioners who work in the same room, as one organization on
one calendar, each with their own patients. Until now every practitioner who keeps clinical
records read every patient's record, since Ley 26.529 makes the institution the custodian,
and no practitioner saw another's appointments. Practitioners who share a room often run
separate practices: neither expects the other to read their patients' contact details or
records, yet they share the room's time and must not register the same person twice.

We decided that a patient still belongs to the organization, the record's custodian, and
keeps a list of **editors**: the practitioners who see and change the patient's details and,
keeping clinical records, read and write their record. The practitioner who registers a patient is the first; any
editor adds another, which is how a patient is shared; only an admin removes one. Every
practitioner sees every patient's name and document, and the whole calendar, but changes
only their own appointments, and on the calendar sees no more of another's than its time,
practitioner and patient. An admin sees and does everything, and is on no list. The rules are in
[access.md](../domain/access.md) and [patients.md](../domain/patients.md#editors).

## Considered

- **Every practitioner reads every record, audited** (ADR-0003 until now): right for one
  practice whose patients move between its practitioners, wrong for two practices sharing
  a room. Sharing a patient keeps the dentist-and-orthodontist case working.
- **A patient owned by one practitioner and shared read-only**: the second practitioner who
  treats them could not write their own notes, and the organization would be custodian in
  name only.
- **Editors remove themselves**: nobody has a reason to, and it would cost an author the
  edit of their own notes. Taking a practitioner off a patient is an admin's correction.
- **Two organizations that share a calendar**: the room's no-overlap rule lives inside one
  organization's object (ADR-0008), and the duplicate check would not reach across.
- **One identity per patient with a file per practitioner**: two copies of every contact
  detail to keep in step, for a case the editors list already covers.

## Consequences

- The duplicate check and the search must not tell a practitioner a phone of a patient they
  do not edit: a phone match is shown only among their own patients.
- A booking with a patient the practitioner does not edit has no contact behind it until an
  editor adds them, nor a note.
- WhatsApp's rules predate this decision: a handoff routed to the appointment's
  practitioner, and a patient the assistant registers, are revisited when WhatsApp returns.

Governs: `src/lib/access.ts`, `actsForEveryone`, `src/organization/patients.ts`, `src/organization/patient-search.ts`, `src/organization/calendar-week.ts`
