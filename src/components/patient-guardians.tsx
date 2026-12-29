import { useStore } from "@tanstack/react-form";
import { useRef, useState } from "react";

import { useFormAction } from "#/components/admin-form.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog, useFormDialog } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { fieldProblems } from "#/components/form-problems.ts";
import {
  documentNumberPlaceholder,
  documentTypeOptions,
  patientMessage,
} from "#/components/patient-form.tsx";
import { RecipientMark } from "#/components/recipient-mark.tsx";
import { AddButton, RecordCard, RecordRow } from "#/components/record-card.tsx";
import { useRemoval } from "#/components/removal.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import {
  guardianRelationshipLabel,
  guardianRelationshipLabels,
  guardianRelationships,
} from "#/lib/guardian-relationships.ts";
import { guardianInputSchema } from "#/lib/guardians.ts";
import type { GuardianInput } from "#/lib/guardians.ts";
import type { DocumentType } from "#/lib/patients.ts";
import { splitPhone } from "#/lib/phones.ts";
import {
  addPatientGuardian,
  changeMessageContact,
  deleteGuardian,
  editGuardian,
  getGuardians,
} from "#/server/guardians.functions.ts";
import type { Guardian } from "#/organization/guardians.ts";
import type { Patient } from "#/organization/patients.ts";

// The patient page's `Responsables`: the guardians, the dialog that adds, edits
// or removes one and says whether the messages go to them, and the prompt to
// add one for a minor, which never blocks a save.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "No tenés permiso para cambiar los responsables de este paciente.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos ese responsable.",
};

type GuardianInputFields = Omit<GuardianInput, "patientId">;

function useAction() {
  return useFormAction(refusalMessages);
}

/** The prompt a minor with no guardian shows. */
export function MinorPrompt(props: { patient: Patient; guardians: Guardian[] }) {
  if (!props.patient.minor || props.guardians.length > 0) {
    return null;
  }
  return (
    <Alert variant="warning">
      <AlertTitle>Falta un responsable</AlertTitle>
      <AlertDescription>Es menor de edad: agregá un responsable.</AlertDescription>
    </Alert>
  );
}

const relationshipOptions = guardianRelationships.map((relationship) => ({
  value: relationship,
  label: guardianRelationshipLabels[relationship],
}));

/** `Responsables`: one row each, opening the guardian's dialog; `+` adds one in the same dialog. */
export function GuardiansCard(props: { patient: Patient; guardians: Guardian[] }) {
  const { patient, guardians } = props;
  const title = useRef<HTMLSpanElement>(null);
  const dialog = useFormDialog(title);
  const [opened, setOpened] = useState<Guardian | null>(null);
  const open = (guardian: Guardian | null) => {
    setOpened(guardian);
    dialog.show();
  };
  return (
    <RecordCard
      title="Responsables"
      titleRef={title}
      action={<AddButton label="Agregar responsable" onClick={() => open(null)} />}
    >
      {guardians.length === 0 ? (
        <p className="text-muted-foreground text-sm">No tiene responsables.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {guardians.map((guardian) => (
            <li key={guardian.id}>
              <RecordRow
                title={guardian.name}
                description={
                  <span className="flex items-center gap-1.5">
                    {guardianRelationshipLabel(guardian.relationship)} · {guardian.phone}
                    {guardian.messageContact && (
                      <RecipientMark on={patient.whatsappConsent} inButton />
                    )}
                  </span>
                }
                onOpen={() => open(guardian)}
              />
            </li>
          ))}
        </ul>
      )}
      {dialog.mounted && (
        <GuardianDialog
          key={dialog.opening}
          patientId={patient.id}
          guardian={opened}
          otherContact={guardians.find((one) => one.messageContact && one.id !== opened?.id)}
          dialog={dialog}
        />
      )}
    </RecordCard>
  );
}

const noGuardian = {
  name: "",
  relationship: "parent" as const,
  phone: "",
  documentType: null,
  documentNumber: null,
  messageContact: false,
};

function guardianValues(guardian: Guardian | null) {
  const held = guardian ?? noGuardian;
  return {
    name: held.name,
    relationship: held.relationship,
    phone: splitPhone(held.phone),
    documentType: (held.documentType ?? "") as string,
    documentNumber: held.documentNumber ?? "",
    messageContact: held.messageContact,
  };
}

const receives = (guardians: Guardian[], guardianId: string) =>
  guardians.some((one) => one.id === guardianId && one.messageContact);

/**
 * A guardian's form and its save: their own fields and, when
 * `Recibe los mensajes` changed, who the messages go to. Each is a request of
 * its own, so the order matters: the messages leave a guardian before their
 * phone changes, and reach one only once their phone is saved, so no reminder
 * due in between goes to a number nobody meant. After one failed halfway, the
 * next try edits the guardian it added, never adds them twice, and settles who
 * the messages go to even when the box is back as it opened.
 */
function useGuardianForm(props: {
  patientId: string;
  guardian: Guardian | null;
  action: ReturnType<typeof useAction>;
  dialog: FormDialogControl;
}) {
  const { patientId, guardian, action, dialog } = props;
  const refresh = useRefresh();
  const [addedId, setAddedId] = useState<string | null>(null);
  const [contactTried, setContactTried] = useState(false);
  const savedId = guardian?.id ?? addedId;

  async function saveFields(fields: GuardianInputFields) {
    if (savedId) {
      const edited = await editGuardian({ data: { ...fields, guardianId: savedId } });
      return edited.ok ? { ok: true as const, id: savedId } : edited;
    }
    const added = await addPatientGuardian({ data: { ...fields, patientId } });
    if (!added.ok) {
      return added;
    }
    setAddedId(added.guardian.id);
    return { ok: true as const, id: added.guardian.id };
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

  async function save(fields: GuardianInputFields, messageContact: boolean) {
    const changed = messageContact !== (guardian?.messageContact ?? false);
    const moves = changed || contactTried;
    if (moves && !messageContact && savedId) {
      const moved = await moveMessages(savedId, false);
      if (!moved.ok) {
        return moved;
      }
      void refresh();
    }
    const saved = await saveFields(fields);
    if (!saved.ok || !moves || !messageContact) {
      return saved;
    }
    // Saved whatever comes next: the page shows them behind it.
    void refresh();
    return moveMessages(saved.id, true);
  }

  return useAppForm({
    defaultValues: guardianValues(guardian),
    onSubmit: async ({ value }) => {
      const { messageContact, ...typed } = value;
      const fields = {
        ...typed,
        documentType: (typed.documentType || null) as DocumentType | null,
      };
      const checked = guardianInputSchema.safeParse(
        { ...fields, patientId },
        { reportInput: true },
      );
      if (!checked.success) {
        dialog.showProblems(fieldProblems(checked.error.issues, patientMessage));
        return;
      }
      if (await action.run(() => save(fields, messageContact))) {
        dialog.hide();
      }
    },
  });
}

/** A guardian added or edited; an existing one has `Quitar`, which asks first. */
function GuardianDialog(props: {
  patientId: string;
  /** As it opened, or none to add one. */
  guardian: Guardian | null;
  /** Who else the messages go to now. */
  otherContact: Guardian | undefined;
  dialog: FormDialogControl;
}) {
  const { guardian, dialog } = props;
  const whatsappOn = useWhatsappOn();
  const action = useAction();
  const form = useGuardianForm({ patientId: props.patientId, guardian, action, dialog });
  const removal = useRemoval({
    title: "¿Quitar este responsable?",
    description: guardian?.messageContact
      ? "Deja de estar a cargo del paciente, y los mensajes vuelven a ir al paciente."
      : "Deja de estar a cargo del paciente.",
    pending: action.pending,
    onConfirm: () => {
      if (guardian) {
        void action
          .run(() => deleteGuardian({ data: { guardianId: guardian.id } }))
          .then((removed) => removed && dialog.hide());
      }
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={action}
      title={guardian ? "Editar responsable" : "Agregar responsable"}
      description={
        whatsappOn
          ? "Quien está a cargo del paciente y puede recibir sus mensajes."
          : "Quien está a cargo del paciente."
      }
      submitLabel={guardian ? "Guardar" : "Agregar responsable"}
      wide
      question={removal.question}
      aside={guardian && removal.button}
    >
      <GuardianFields form={form} otherContact={props.otherContact} />
    </FormDialog>
  );
}

/** A guardian's name and relationship; the phone and whether the messages go to it; the document. */
function GuardianFields(props: {
  form: ReturnType<typeof useGuardianForm>;
  otherContact: Guardian | undefined;
}) {
  const { form, otherContact } = props;
  // With WhatsApp off the box is hidden; its value stays as it opened, so the save moves no messages.
  const whatsappOn = useWhatsappOn();
  const documentType = useStore(form.store, (state) => state.values.documentType);
  return (
    <>
      <form.AppField name="name">
        {(field) => <field.TextField label="Nombre" size="half" required />}
      </form.AppField>
      <form.AppField name="relationship">
        {(field) => (
          <field.SelectField label="Relación" size="half" required options={relationshipOptions} />
        )}
      </form.AppField>
      <form.AppField name="phone">
        {(field) => <field.PhoneField label="Teléfono" size="half" required />}
      </form.AppField>
      {whatsappOn && (
        <form.AppField name="messageContact">
          {(field) => (
            <field.CheckboxField
              legend="Mensajes"
              label="Recibe los mensajes"
              size="half"
              hint={
                otherContact
                  ? `En lugar de ${otherContact.name}: van a un solo teléfono.`
                  : "Van a su teléfono en lugar del del paciente."
              }
            />
          )}
        </form.AppField>
      )}
      <form.AppField name="documentType">
        {(field) => (
          <field.SelectField
            label="Tipo de documento"
            size="half"
            startsRow
            optional
            options={documentTypeOptions}
          />
        )}
      </form.AppField>
      <form.AppField name="documentNumber">
        {(field) => (
          <field.TextField
            label="Número de documento"
            size="half"
            optional
            placeholder={documentNumberPlaceholder(documentType)}
          />
        )}
      </form.AppField>
    </>
  );
}
