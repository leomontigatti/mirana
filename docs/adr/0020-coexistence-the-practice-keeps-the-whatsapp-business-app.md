# ADR-0020: A practice may keep the WhatsApp Business app on its number; a reply typed on the phone holds the conversation

**Status**: accepted; built (#565): echoes holding the conversation, with its formal
verification (#572), edits and deletions (#573), and conversations found by user id
first (#578). Checked in production on 2026-12-21: the coexistence signup, a patient's
message, an echo shown as from the phone and holding the conversation, and an inbox
reply mirrored onto the phone. Two edge cases are left,
parked in #574: an echo stored before the patient message it answers, in a separate
delivery, never counts as answering it, and a reaction taken back on the phone still
holds the conversation. Amends [ADR-0010](./0010-whatsapp-cloud-api-number-per-organization.md),
which allowed only a new number.

Date: 2026-12-10. Decided with the business owner.

A practice connects either a new number used only through mirana, as ADR-0010 says, or
its own number in **coexistence**: the WhatsApp Business app stays on the phone and
mirana's assistant works on the same number through the Cloud API. The reason is cost: what
staff type in the Business app is free and is bound by no 24-hour window, while every
message sent through the API is billed once the free monthly allowance is used. The channel
side (signup in coexistence mode, the extra webhook fields, the number leaving) is
underthing's, and reaches mirana as the events of [ADR-0019](./0019-the-channel-contract-between-mirana-and-underthing.md)'s
contract. This record is what mirana does with them.

## A reply typed on the phone

Meta sends mirana an **echo** of each message the business sends from the Business app or
a linked device, and mirrors the assistant's messages onto the phone. An echo names no
member, so it cannot tell reception from a practitioner.

- **An echo holds the conversation, for the phone**, as a person taking it over in the
  inbox does: the assistant stays silent in it, still judges each patient message, and
  the emergency reply still goes. The inbox shows it as answered from the phone; anyone
  who reads the conversation may take it from the phone or give it back to the
  assistant. The assistant takes it back after the admin's return time, counted from
  the latest echo's own time as Meta gives it, not from when it arrived: Meta may
  deliver an echo again for up to 7 days.
- **An edit or a deletion the business makes on the phone** updates the echoed message in
  the conversation and counts as a person writing: it restarts the hold's time.
- **An echo closes an open handoff to reception**, as a person's reply reaching the
  patient does. It does not close a handoff to the practitioner, which only a
  practitioner who keeps clinical records settles: a practitioner who answered on the
  phone closes it in the app.
- **An echo that comes first drops the assistant's reply not sent yet**, as a takeover in
  the inbox does. A reply already sent cannot be recalled. This adds an actor writing the
  hold, so building it needs a formal verification of holds and handoffs against the
  assistant's reply ([review.md](../agents/review.md#formal-verification)).
- **An echo to a user mirana has no conversation with** creates the conversation, keeps
  the echo, and holds it for the phone, so the assistant does not answer whoever staff
  wrote to (a new patient, a supplier). This keeps nothing new: anyone who writes to the
  number is kept already.
- An echo mirana cannot show (a contact card, a poll) is kept as a placeholder that says
  so, not dropped.

## Who a message is from

Meta names a WhatsApp user by phone and by a business-scoped user id, and coexistence's
events (and, as usernames roll out, any event) may carry only the id. A conversation is
found by the user id first, then by the phone; an event that carries both fills in the
one the conversation lacks. A conversation has a phone, a user id, or both, and mirana
sends to the id when it has one, which follows the person to a new number, else to the
phone; a patient's appointment messages go to the patient's phone.

A patient is still found by phone only: a user id is never on a patient's record. A
conversation with no phone is that of a number of no patient, handed to reception
whatever it writes. The assistant never asks for a phone to find a patient: anyone could
type another's number and be told about their appointments. Reception links such a
conversation to a patient in the app, and the link then stands for the patient's number.
That link is a person's judgement mirana cannot check, as typing a patient's phone is.

## The patient's edits and deletions

The conversation shows them as WhatsApp does: the new words, or that the message was
deleted; the first version stays in the audit record only. An edit before the
assistant's turn runs is what the turn reads; after it, the edit starts no turn and
changes no proposal, so a `sí` edited to `no` does not undo an accepted change: reception
sees the edit. A deletion starts nothing, and a message deleted before its turn drops
out of it.

## History and contacts stay out

mirana keeps no chat history and no contacts from the Business app. The history (up to
180 days of every chat, patients' health messages and people who are not patients
alike, never judged by the model) stays on the phone, where staff have it; mirana's
inbox starts at the connection. Patients come from mirana's records and from the
assistant registering a number, never from an address book that mixes suppliers and
family with them. Whatever of either underthing delivers is dropped unseen, and a
refusal to share the history changes nothing. Meta lets a connection ask for its history
once, within 24 hours of signup, so a practice that wants it in mirana later connects
again.

## The window and costs

The window still opens only on the patient's message, which mirana receives either way.
An echo neither opens nor extends it, and is not counted among the messages Meta bills.
A late reply written in the inbox still waits behind the reopen template; one typed on
the phone needs none.

## Connecting and disconnecting

The connect screen offers both choices, neither picked. Coexistence lists what changes
before Meta's signup opens: groups are not synced, broadcast lists become read-only,
disappearing messages, view-once and live location are off, linked devices must be linked
again (WhatsApp for Windows is not supported), automatic lists and Meta's Business Agent
must be off, the number sends at most 20 messages a second, the main phone must open the app at least every 14 days or Meta disconnects
the number, a reply typed on the phone holds the conversation, and mirana imports no old
chats or contacts. A practice changes mode only by disconnecting and connecting again.

When the number leaves (the practice disconnects it from the Business app, Meta
disconnects it, or it is offboarded), mirana marks the connection disconnected as it
does a failed one, and tells every active admin why, naming the 14-day rule when that was
the cause. Nothing goes out meanwhile: messages due wait, reminders are not sent and count
as not delivered, and held replies stay in the inbox. The settings offer to connect again;
the same number coming back resumes, and its conversations stay.

## Considered options

- **Echoes shown only**, with the assistant answering as before: the patient gets two
  replies whenever staff answer on the phone.
- **Templates only on a coexistence number**, no assistant chat: drops the product's
  point for the practices that save most by coexistence.
- **An echo closes every open handoff**: a reply from the phone, perhaps reception's,
  would settle a health question only a practitioner may settle.
- **Keeping the history**, all of it or only known patients' chats read-only: more health
  data held, messages the model never judged, and consent to work out, for context staff
  already have on the phone.
- **Matching or creating patients from the contacts**: an address book is no patient
  record.
- **Keying conversations on the phone alone**: Meta already leaves it out of some
  events, and will of more.

## Consequences

- ADR-0010's "no phone" no longer holds for a coexistence practice: staff read every
  message on the phone too. The rule that only a practitioner settles a health question
  holds in mirana; what someone types on the phone is theirs.
- The conversation is keyed on a WhatsApp user, not a phone: a schema change, cheap
  while no practice is connected.
- The hold gains a holder that is no member, and its clock a time that comes from Meta.

Governs: `src/organization/conversation-holds.ts`, `src/organization/whatsapp-schema.ts`, `src/lib/embedded-signup.ts`
