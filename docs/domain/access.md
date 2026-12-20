# Access

Three roles, and a member can hold any combination of them: admin, receptionist
and practitioner. The first version offers no receptionist: practitioners register
their patients and book their own appointments, and the receptionist's rules below
wait for its return. Who sees a patient is decided per patient, by their editors
([ADR-0022](../adr/0022-a-patient-is-seen-by-their-editors.md)).

- **Staff accounts are created by an admin**, with a starting password the member
  must replace at their first sign-in; the first admin comes from the setup
  script. There are no invitations, now or later, and no public sign-up.
- **An admin changes roles, and deactivates a member** who left: deactivation
  ends their open sessions and refuses their sign-in, deletes nothing, and sends
  a practitioner's future appointments to the "to reschedule" list
  ([appointments.md](./appointments.md#rescheduling)). The last active admin can neither lose the role nor be deactivated, nor can
  the last handoff contact who keeps clinical records
  ([assistant.md](./assistant.md#handoff)).

| Who          | Schedules      | Appointments              | Patients                                     | Clinical records          |
| ------------ | -------------- | ------------------------- | -------------------------------------------- | ------------------------- |
| Admin        | edit all       | all                       | all                                          | all                       |
| Receptionist | read           | all                       | all                                          | no                        |
| Practitioner | edit their own | see all, change their own | name and document of all; the rest if editor | their patients' if editor |

- **An admin sees and does everything**, and reads every clinical record; writing in
  one stays with the practitioners who keep records
  ([clinical-records.md](./clinical-records.md)). Holding the role is a deliberate
  choice: a practitioner who is also an admin sees every other practitioner's patients.
  Every read of a record is audited, an admin's too.
- **A patient's editors** are the practitioners who see and change the patient's
  details, contact, coverage and guardians included, and, keeping clinical records,
  read and write their record ([clinical-records.md](./clinical-records.md#who-writes)). The patient belongs to the
  organization, which Ley 26.529 makes the record's custodian; the editors are who,
  inside it, may see them. An admin is never put on a list for being an admin; a
  member who also holds the practitioner role may be on lists as a practitioner,
  and that entry counts if the admin role is later removed.
- **Every practitioner sees every patient's name and document**, in the search and
  in the duplicate check, so the same person is not registered twice. Nothing else
  about a patient they do not edit reaches them there, a phone match included; their
  page shows only that and the practitioner's own appointments with them
  ([patients.md](./patients.md#editors)).
- **Receptionists never see clinical records.** They see every appointment, see and
  change every patient's details, coverage and guardians included, without being on
  their editors list, and read every WhatsApp conversation, a patient's health words
  included: patients write to the organization, and reception acts on what it reads,
  bound by professional secrecy ([ADR-0013](../adr/0013-reception-reads-every-conversation.md)).
  The clinical record is what Ley 26.529 protects, and it stays with the editors and
  the admins.
- **A practitioner reads only the WhatsApp conversations handed to them**, not
  every conversation of their patients; the link between a number and its
  patients still routes a handoff to the appointment's practitioner
  ([assistant.md](./assistant.md#inbox)).
- **Every practitioner sees the whole calendar**, since practitioners who share a
  room share its time. Another practitioner's appointment shows its time, its
  practitioner and its patient, never its medical service or note, which say something
  about the patient's health. A practitioner books, edits and cancels only their own
  appointments ([appointments.md](./appointments.md#calendar)).
- **Schedules** are edited by admins and by each practitioner for their own,
  so reception cannot change a practitioner's hours behind their back.
