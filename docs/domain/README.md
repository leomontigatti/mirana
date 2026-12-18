# Domain rules

The rules behind the terms in [GLOSSARY.md](../../GLOSSARY.md), agreed with the
business owner on 2026-10-27. The database-level guarantees that enforce some of
them are in [ADR-0003](../adr/0003-scheduling-and-clinical-records.md).

- [Access](./access.md): roles, and who sees what.
- [Scheduling](./scheduling.md): offices, rooms, schedules, time off, closures.
- [Appointments](./appointments.md): medical services, statuses, rescheduling, overbooking.
- [Patients](./patients.md): the registry, identity, guardians, consent.
- [Messages](./messages.md): templates, reminders, staff notifications.
- [Assistant](./assistant.md): what it does for patients, proposals,
  the inbox, handoff, communication rules, trying it.
- [Clinical records](./clinical-records.md): notes and their versions in the first version; alerts, attachments and copies after it.

## Scope

mirana serves one business today, a dental practice. The organization, its one
office and its first admin are created by a script; there is no public sign-up, and
nothing adds a second office or archives the first. The data model stays
multi-organization.

The first version serves practitioners who share a room: one calendar every
practitioner sees, each booking and changing their own appointments, and patients
seen in full by their editors ([access.md](./access.md)). Practitioners register
their patients and book in the app; there is no receptionist, and the clinic's admin
is an account of its own, not one of the practitioners. A patient's clinical
record holds notes, written on their own or from an appointment
([clinical-records.md](./clinical-records.md)). mirana bills nothing.

Not in the first version, in rough order of arrival:

- WhatsApp: reminders, the inbox, and the assistant that lets patients book, cancel
  and reschedule ([assistant.md](./assistant.md#for-patients), [messages.md](./messages.md)).
  The first version ships with one setting that switches it off for the whole
  deployment. Where the other docs describe it, they describe its return.
- The receptionist role ([access.md](./access.md)).
- Asking in the app to become a patient's editor, in the second version
  ([patients.md](./patients.md#editors)).
- Clinical records beyond notes ([clinical-records.md](./clinical-records.md)): files,
  medical alerts, voiding and the patient's copy. The odontogram is their first
  structured feature.
- A medical service's price, and the patient's part per insurer.
- Booking requests that wait for the practitioner's approval
  ([appointments.md](./appointments.md#booking-by-whatsapp)).
- A practitioner's licence number.
- Reply examples the assistant imitates ([assistant.md](./assistant.md#communication-rules)).
- Merging two patients.
- Treatment plans and quotes.
- A waitlist that offers freed times to other patients.
- Recurring appointments.
- Importing the national holiday calendar.
- Digital signatures (Ley 25.506) for consent forms.
- Billing, payments and insurer settlements.
- Online consultations: every appointment happens in a room.
