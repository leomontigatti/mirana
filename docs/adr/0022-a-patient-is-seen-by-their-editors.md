# ADR-0022: A patient's details and record are seen by their editors; every practitioner sees the calendar

Date: 2026-12-18. Decided by the business owner. Not built yet. Amends
[ADR-0003](./0003-scheduling-and-clinical-records.md)'s clinical access and
[ADR-0013](./0013-reception-reads-every-conversation.md)'s practitioner-only record.

The first version's case is two practitioners who work in the same room, as one
organization on one calendar, each with their own patients. Until now every practitioner
who keeps clinical records read every patient's record, on the ground that Ley 26.529
makes the institution the custodian, and a practitioner saw none of another's
appointments. Two practitioners who share a room often run separate practices, and
neither expects the other to read their patients' contact details or records. They do
need to see each other's bookings, since they share the room's time, and to find each
other's patients, so the same person is not registered twice.

We decided:

- **The patient still belongs to the organization**, which stays the record's custodian.
  Each patient keeps a list of **editors**: the practitioners who see and change their
  details and their clinical record. The practitioner who registers a patient becomes
  their first editor.
- **Sharing a patient is adding an editor**, and there is no read-only share: a general
  dentist and an orthodontist who treat the same patient both write in the record. Any
  editor adds another; a practitioner removes only themselves; an admin changes the list.
  A patient whose last editor leaves the list is seen in full only by admins. Every
  change to the list is audited.
- **Every practitioner sees every patient's name and document**, so the search and the
  duplicate check work across practitioners. Contact details, coverage, guardians and the
  clinical record stay with the editors.
- **Every practitioner sees the whole calendar**: another practitioner's appointment
  shows its time, practitioner and patient, never its medical service, note or status. A
  practitioner books, edits and cancels only their own appointments, and may book one with
  a patient they are not an editor of. The booking makes them no editor: they ask an editor
  to add them, in person in the first version.
- **An admin sees and does everything**, a clinical record included, and every read of a
  record is audited as anyone's is. Holding the admin role is a deliberate choice: a
  practitioner who is also an admin sees the other practitioners' patients. The clinic of
  the first version gives the role to a separate account.
- **Reception keeps its access**: every appointment and every patient's details, never a
  clinical record. The first version has no receptionist.

## Considered

- **Every practitioner reads every record, audited** (ADR-0003 until now): right for one
  practice whose patients move between its practitioners, wrong for two practices sharing
  a room. Sharing a patient keeps the dentist-and-orthodontist case working.
- **A patient owned by one practitioner, shared read-only**: the second practitioner who
  treats them could not write their own notes, and ownership would leave the organization
  as custodian in name only.
- **Two organizations that share a calendar**: the room's no-overlap rule lives inside
  one organization's object (ADR-0008), and the duplicate check would not reach across.
- **One identity per patient, with a separate file per practitioner**: two copies of
  every contact detail to keep in step, for a case the editors list already covers.

## Consequences

- The duplicate check names a match the registering practitioner is not an editor of by
  its name and document only, and never says which phone matched.
- A practitioner's search by phone finds only the patients they edit, since a phone
  match would tell them a patient's number.
- A booking with a patient the practitioner does not edit has no contact behind it until
  an editor adds them.

Governs: `src/lib/access.ts`, `actsForEveryone`, `src/organization/patients.ts`, `src/organization/patient-search.ts`, `src/organization/calendar-week.ts`
