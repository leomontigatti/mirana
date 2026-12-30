import { useState } from "react";

import { AddButton } from "#/components/add-button.tsx";
import { DialogQuestion } from "#/components/dialog-question.tsx";
import { DocumentFields } from "#/components/document-fields.tsx";
import { documentTypeToSave, personProblems, phoneHintOf } from "#/components/person-form.ts";
import { RecipientMark } from "#/components/recipient-mark.tsx";
import { RemoveButton } from "#/components/remove-button.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field, FieldGrid, FieldSet } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PhoneInput } from "#/components/ui/phone-input.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { RecordRow, RecordRows } from "#/components/ui/record-row.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useRemovableForm } from "#/hooks/use-removable-form.ts";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { formatPhone, phoneFieldValue } from "#/lib/argentine-phone.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import {
  guardianRelationshipLabel,
  guardianRelationshipLabels,
  guardianRelationships,
} from "#/lib/guardian-relationships.ts";
import type { GuardianRelationship } from "#/lib/guardian-relationships.ts";
import { guardianInputSchema } from "#/lib/guardians.ts";
import type { GuardianInput } from "#/lib/guardians.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { phoneEntryOf } from "#/lib/phones.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { Guardian } from "#/organization/guardians.ts";
import type { Patient } from "#/organization/patients.ts";
import {
  addPatientGuardian,
  changeMessageContact,
  deleteGuardian,
  editGuardian,
  getGuardians,
} from "#/server/guardians.functions.ts";

// The patient page's `Responsables`: the guardians, and the dialog that adds, edits or removes one
// and says whether the messages go to them.

const refusals = {
  ...commonRefusals,
  forbidden: { text: "No tenés permiso para cambiar los responsables de este paciente." },
  notFound: { text: "Ya no encontramos a este responsable." },
  changed: { text: "Alguien lo cambió mientras tanto. Cerrá y volvé a abrirlo." },
};

/** One row each, which opens the guardian's dialog; `+` adds one in the same dialog. */
export function GuardiansCard(props: { patient: Patient; guardians: Guardian[] }) {
  const { patient, guardians } = props;
  const { create, edit, record, shown } = useRecordDialog<Guardian>();
  return (
    <RecordCard
      title="Responsables"
      action={<AddButton label="Agregar responsable" onClick={create} />}
    >
      {guardians.length === 0 ? (
        <p className="text-muted-foreground">No tiene responsables.</p>
      ) : (
        <RecordRows>
          {guardians.map((guardian) => (
            <RecordRow
              key={guardian.id}
              title={guardian.name}
              description={`${guardianRelationshipLabel(guardian.relationship)} · ${formatPhone(guardian.phone)}`}
              badge={
                guardian.messageContact && <RecipientMark on={patient.whatsappConsent} isInRow />
              }
              onOpen={() => edit(guardian)}
            />
          ))}
        </RecordRows>
      )}
      <Dialog {...shown}>
        <DialogContent size="wide">
          <GuardianForm
            key={record?.id}
            patientId={patient.id}
            guardian={record}
            otherContact={guardians.find((one) => one.messageContact && one.id !== record?.id)}
            onClose={() => shown.onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
    </RecordCard>
  );
}

const relationships = guardianRelationships.map((relationship) => ({
  value: relationship,
  label: guardianRelationshipLabels[relationship],
}));

interface GuardianValues {
  name: string;
  relationship: GuardianRelationship;
  phone: string;
  messageContact: boolean;
  documentType: string;
  documentNumber: string;
}

const blankGuardian: GuardianValues = {
  name: "",
  relationship: "parent",
  phone: "",
  messageContact: false,
  documentType: "",
  documentNumber: "",
};

const guardianValues = (guardian: Guardian): GuardianValues => ({
  name: guardian.name,
  relationship: guardian.relationship,
  phone: phoneFieldValue(guardian.phone),
  messageContact: guardian.messageContact,
  documentType: guardian.documentType ?? "",
  documentNumber: guardian.documentNumber ?? "",
});

const guardianInputOf = ({
  messageContact: _asked,
  ...values
}: GuardianValues): Omit<GuardianInput, "patientId"> => ({
  ...values,
  phone: phoneEntryOf(values.phone),
  documentType: documentTypeToSave(values.documentType),
});

/** What a save leaves of them, as the server reads it. */
function savedValues(patientId: string, values: GuardianValues): Partial<Guardian> {
  const read = guardianInputSchema.safeParse({ ...guardianInputOf(values), patientId });
  return { ...read.data, messageContact: values.messageContact };
}

const receives = (guardians: Guardian[], guardianId: string) =>
  guardians.some((one) => one.id === guardianId && one.messageContact);

/**
 * A guardian's save: their own fields and, when `Recibe los mensajes` changed, who the messages go
 * to. Each is a request of its own, so the order matters: the messages leave a guardian before their
 * phone changes, and reach one only once their phone is saved, so no reminder due in between goes to a
 * number nobody meant. After a try that failed, maybe halfway, the next one edits the guardian it
 * added, never adds them twice, settles who the messages go to even when the box is back as it opened,
 * and saves over what was `sent` but never over what someone else changed.
 */
function useGuardianSave(patientId: string, guardian: Guardian | null) {
  const refresh = useRefresh();
  const [added, setAdded] = useState<Guardian | null>(null);
  const [contactTried, setContactTried] = useState(false);
  const [sent, setSent] = useState<Partial<Guardian>[]>([]);
  const opened = guardian ?? added;
  const savedId = opened?.id;

  async function saveFields(fields: Omit<GuardianInput, "patientId">) {
    if (savedId) {
      const edited = await editGuardian({ data: { ...fields, guardianId: savedId } });
      return edited.ok ? { ok: true as const, id: savedId } : edited;
    }
    const answer = await addPatientGuardian({ data: { ...fields, patientId } });
    if (!answer.ok) {
      return answer;
    }
    setAdded(answer.guardian);
    return { ok: true as const, id: answer.guardian.id };
  }

  async function moveMessages(guardianId: string, toGuardian: boolean) {
    setContactTried(true);
    // Asked now, not taken from the page: someone else may have chosen another
    // guardian since, whom unticking this one must not clear.
    const current = await getGuardians({ data: { patientId } });
    if (!current.ok || receives(current.guardians, guardianId) === toGuardian) {
      return current;
    }
    const change = { patientId, guardianId: toGuardian ? guardianId : null };
    return changeMessageContact({ data: change }).catch(async (error: unknown) => {
      // Its answer may be all that was lost: then it is saved, and the page reads it again.
      const now = await getGuardians({ data: { patientId } });
      if (now.ok && receives(now.guardians, guardianId) === toGuardian) {
        return now;
      }
      throw error;
    });
  }

  /** Refuses one that someone else changed since it opened; what an earlier try left is not that. */
  async function unchanged() {
    if (!opened) {
      return null;
    }
    const now = await getGuardians({ data: { patientId } });
    return now.ok ? changedMeanwhile(opened, now.guardians, sent) : now;
  }

  async function save(values: GuardianValues) {
    const refused = await unchanged();
    if (refused) {
      return refused;
    }
    setSent((tries) => [...tries, savedValues(patientId, values)]);
    return saveInOrder(values);
  }

  async function saveInOrder(values: GuardianValues) {
    const { messageContact } = values;
    const moves = messageContact !== (guardian?.messageContact === true) || contactTried;
    if (moves && !messageContact) {
      const refused = await stopMessages();
      if (refused) {
        return refused;
      }
    }
    const saved = await saveFields(guardianInputOf(values));
    if (!saved.ok || !moves || !messageContact) {
      return saved;
    }
    // Saved whatever comes next: the page shows them behind it.
    void refresh();
    return moveMessages(saved.id, true);
  }

  /** The messages go back to the patient; what refused it, if anything did. */
  async function stopMessages() {
    const moved = savedId ? await moveMessages(savedId, false) : null;
    void refresh();
    return moved?.ok ? null : moved;
  }

  const remove = async (listed: Guardian) =>
    (await unchanged()) ?? deleteGuardian({ data: { guardianId: listed.id } });

  return { save, remove, hasTried: sent.length > 0 };
}

/** A guardian added (`null`) or edited; an existing one has `Quitar`, which asks first. */
function GuardianForm(props: {
  patientId: string;
  guardian: Guardian | null;
  /** Who else the messages go to now. */
  otherContact: Guardian | undefined;
  onClose: () => void;
}) {
  const { patientId, guardian, otherContact, onClose } = props;
  const whatsappOn = useWhatsappOn();
  const [values, setValues] = useState(() => (guardian ? guardianValues(guardian) : blankGuardian));
  const { save, remove, hasTried } = useGuardianSave(patientId, guardian);
  const form = useRemovableForm({ tag: "guardian", refusals, values, onClose });
  const { problems } = form;
  const change = (changed: Partial<GuardianValues>) =>
    setValues((held) => ({ ...held, ...changed }));

  const submit = () =>
    form.submit(
      personProblems(guardianInputSchema, { ...guardianInputOf(values), patientId }, values),
      () => save(values),
      hasTried,
    );

  return (
    <DialogQuestion question={form.question} onCancel={form.drop}>
      <DialogHeader
        title={guardian ? guardian.name : "Agregar responsable"}
        description={
          whatsappOn
            ? "Quien está a cargo del paciente y puede recibir sus mensajes."
            : "Quien está a cargo del paciente."
        }
      />
      <SaveForm
        problems={problems}
        isSaving={form.isSaving}
        submitLabel={guardian ? "Guardar cambios" : "Agregar responsable"}
        onSubmit={submit}
        onCancel={form.cancel}
        aside={
          guardian && (
            <RemoveButton
              disabled={form.isSaving}
              onClick={() =>
                form.askToRemove({
                  title: `¿Quitar a ${guardian.name}?`,
                  description: guardian.messageContact
                    ? "Deja de estar a cargo del paciente, y los mensajes vuelven a ir al paciente."
                    : "Deja de estar a cargo del paciente.",
                  call: () => remove(guardian),
                })
              }
            />
          )
        }
      >
        <FieldGrid pairs>
          <Field label="Nombre" size="half" problem={problems.get("name")}>
            <Input
              autoComplete="off"
              value={values.name}
              onValueChange={(name) => change({ name })}
            />
          </Field>
          <Field label="Relación" size="half">
            <Select
              options={relationships}
              value={values.relationship}
              onValueChange={(relationship) => {
                if (isOneOf(guardianRelationships, relationship)) {
                  change({ relationship });
                }
              }}
            />
          </Field>
          <Field
            label="Teléfono"
            size="half"
            hint={phoneHintOf(values.phone)}
            problem={problems.get("phone")}
          >
            <PhoneInput
              autoComplete="off"
              value={values.phone}
              onValueChange={(phone) => change({ phone })}
            />
          </Field>
          {/* With WhatsApp off it stays as it opened, so the save moves no messages. */}
          {whatsappOn && (
            <FieldSet
              legend="Mensajes"
              size="half"
              hint={
                otherContact
                  ? `En lugar de ${otherContact.name}: van a un solo teléfono.`
                  : "Van a su teléfono y no al del paciente."
              }
            >
              <Checkbox
                checked={values.messageContact}
                onCheckedChange={(messageContact) => change({ messageContact })}
              >
                Recibe los mensajes
              </Checkbox>
            </FieldSet>
          )}
          <DocumentFields
            type={values.documentType}
            number={values.documentNumber}
            onTypeChange={(documentType) => change({ documentType })}
            onNumberChange={(documentNumber) => change({ documentNumber })}
            typeProblem={problems.get("documentType")}
            numberProblem={problems.get("documentNumber")}
          />
        </FieldGrid>
      </SaveForm>
    </DialogQuestion>
  );
}
