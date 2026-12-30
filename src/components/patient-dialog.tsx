import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { DocumentFields } from "#/components/document-fields.tsx";
import { PossibleDuplicates } from "#/components/possible-duplicates.tsx";
import { patientRefusals } from "#/components/patient-problems.ts";
import { phoneHintOf } from "#/components/person-form.ts";
import { patientSearchQueries } from "#/components/patient-search.ts";
import {
  editedPatient,
  patientInputOf,
  patientProblems,
  patientValues,
  typedPatient,
} from "#/components/patient-values.ts";
import type { PatientValues } from "#/components/patient-values.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { DateInput } from "#/components/ui/date-time-input.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field, FieldGrid } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PhoneInput } from "#/components/ui/phone-input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useEditorChoices, useNamesEditor } from "#/hooks/use-editor-choices.ts";
import { useInPlace } from "#/hooks/use-in-place.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSamePatient } from "#/hooks/use-same-patient.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { requiredText } from "#/lib/form-text.ts";
import { patientName } from "#/lib/patients.ts";
import type { DuplicateCandidate, Patient, PatientIdentity } from "#/organization/patients.ts";
import { addPatient, editPatient, getPatientDetails } from "#/server/patients.functions.ts";

/** A patient's data in a dialog: a new one's (`null`), or an edit of all of it. */
export const PatientDialog = (props: {
  patient: Patient | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Who to go on with: the one registered, or one already there it turned out to be. */
  onPick: (patient: PatientIdentity) => void;
}) => (
  <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent size="wide">
      <PatientForm
        patient={props.patient}
        onPick={props.onPick}
        onClose={() => props.onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
);

/** An edit saves over the patient as they are now, so what someone else changed meanwhile stays. */
async function saveEdit(
  patient: Patient,
  written: PatientValues,
  confirmDuplicates: boolean,
): ReturnType<typeof editPatient> {
  const now = await getPatientDetails({ data: { patientId: patient.id } });
  if (!now.ok) {
    return now;
  }
  if (!now.inFull) {
    return { ok: false, reason: "forbidden" };
  }
  const values = editedPatient(patientValues(patient), written, patientValues(now.patient));
  return editPatient({
    data: { ...patientInputOf(values), patientId: patient.id, confirmDuplicates },
  });
}

type Sent =
  | { ok: true; patient: Patient }
  | { ok: true; candidates: DuplicateCandidate[] }
  | { ok: false; reason: keyof typeof patientRefusals };

/** What the form holds, and its save, which can turn into a question about `candidates`. */
function usePatientForm(props: {
  patient: Patient | null;
  /** What was typed looking for someone who is not registered: a new one starts from it. */
  typed?: string;
  onPick: (patient: PatientIdentity) => void;
  onClose: () => void;
}) {
  const { onClose, onPick } = props;
  // As it opened: the page behind reads them again while it saves.
  const [patient] = useState(props.patient);
  const [opened] = useState(() =>
    patient ? patientValues(patient) : typedPatient(props.typed ?? ""),
  );
  const [values, setValues] = useState<PatientValues>(opened);
  const [editorId, setEditorId] = useState("");
  /** Who has the document a save was refused for. */
  const [holder, setHolder] = useState<PatientIdentity | null>(null);
  const asksEditor = useNamesEditor() && patient === null;
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  const { problems, setProblems, isSaving, save } = useSave("patient-save", patientRefusals);
  const { shown: candidates, show, back } = useInPlace<DuplicateCandidate[]>();
  const leave = useDialogForm({ values: { ...values, editorId }, isSaving });

  /** What the server answered: a likely duplicate is no refusal, but a question. */
  async function send(confirmDuplicates: boolean): Promise<Sent> {
    const answer = await (patient
      ? saveEdit(patient, values, confirmDuplicates)
      : addPatient({
          data: {
            ...patientInputOf(values),
            confirmDuplicates,
            ...(asksEditor && { editorId }),
          },
        }));
    if (answer.ok) {
      return { ok: true, patient: answer.patient };
    }
    if (answer.reason === "possibleDuplicates") {
      return { ok: true, candidates: answer.candidates };
    }
    // Back to the form before it says what is wrong, which takes the focus.
    back();
    if (answer.reason === "documentTaken") {
      setHolder(answer.patient);
    }
    return { ok: false, reason: answer.reason };
  }

  const saveWith = (confirmDuplicates: boolean) =>
    save(
      () =>
        send(confirmDuplicates).catch((error: unknown) => {
          back();
          throw error;
        }),
      async (answer, isHere) => {
        if ("candidates" in answer) {
          show(answer.candidates);
          return;
        }
        // A search made before the save would still find them as they were.
        void queryClient.invalidateQueries({ queryKey: patientSearchQueries });
        await refresh();
        if (isHere()) {
          onClose();
          if (!patient) {
            onPick(answer.patient);
          }
        }
      },
    );

  function submit() {
    setHolder(null);
    const wrong = patientProblems(values);
    if (asksEditor && editorId === "") {
      wrong.set("editorId", requiredText);
    }
    if (wrong.size > 0) {
      setProblems(wrong);
    } else if (patient && JSON.stringify(values) === JSON.stringify(opened)) {
      onClose();
    } else {
      void saveWith(false);
    }
  }

  return {
    fields: { values, opened, ownId: patient?.id, holder, problems, setValues },
    editor: asksEditor && {
      value: editorId,
      onChange: setEditorId,
      problem: problems.get("editorId"),
    },
    problems,
    isSaving,
    candidates,
    submit,
    confirm: () => void saveWith(true),
    back,
    cancel: () => leave(onClose),
  };
}

/** The form alone, for a dialog that already holds something else, such as a booking. */
export function PatientForm(props: Parameters<typeof usePatientForm>[0]) {
  const form = usePatientForm(props);
  const whatsappOn = useWhatsappOn();
  const isNew = props.patient === null;
  return (
    <>
      {/* Hidden, not taken away: it keeps what was written. */}
      <div className={form.candidates ? "hidden" : "contents"}>
        <DialogHeader
          title={isNew ? "Nuevo paciente" : "Editar datos"}
          description={
            !isNew && whatsappOn
              ? "Los recordatorios y avisos de sus turnos van a este teléfono, salvo que los reciba un responsable."
              : undefined
          }
        />
        <SaveForm
          problems={form.problems}
          isSaving={form.isSaving}
          submitLabel={isNew ? "Registrar paciente" : "Guardar cambios"}
          onSubmit={form.submit}
          onCancel={form.cancel}
        >
          <FieldGrid pairs>
            <PatientFields {...form.fields} />
            {form.editor && <EditorField {...form.editor} />}
          </FieldGrid>
        </SaveForm>
      </div>
      {form.candidates && (
        <PossibleDuplicates
          candidates={form.candidates}
          confirmLabel={isNew ? "Registrar igual" : "Guardar igual"}
          isSaving={form.isSaving}
          onUse={(candidate) => {
            props.onClose();
            props.onPick(candidate);
          }}
          onConfirm={form.confirm}
          onCancel={form.back}
        />
      )}
    </>
  );
}

function PatientFields(props: {
  values: PatientValues;
  opened: PatientValues;
  ownId: string | undefined;
  holder: PatientIdentity | null;
  problems: Problems;
  setValues: (change: (held: PatientValues) => PatientValues) => void;
}) {
  const { values, holder, problems } = props;
  const same = useSamePatient(values, props.opened, props.ownId);
  const change = (key: keyof PatientValues) => (value: string) =>
    props.setValues((held) => ({ ...held, [key]: value }));
  const text = (key: keyof PatientValues) => ({ value: values[key], onValueChange: change(key) });
  return (
    <>
      <Field label="Nombre" size="half" problem={problems.get("firstName")}>
        <Input autoComplete="off" {...text("firstName")} />
      </Field>
      <Field label="Apellido" size="half" problem={problems.get("lastName")}>
        <Input autoComplete="off" {...text("lastName")} />
      </Field>
      <Field
        label="Teléfono"
        size="half"
        startsRow
        hint={phoneHintOf(values.phone)}
        warning={same.phone && `${patientName(same.phone)} tiene el mismo teléfono.`}
        problem={problems.get("phone")}
      >
        <PhoneInput autoComplete="off" {...text("phone")} />
      </Field>
      <Field optional label="Fecha de nacimiento" size="half" problem={problems.get("birthDate")}>
        <DateInput {...text("birthDate")} />
      </Field>
      <DocumentFields
        type={values.documentType}
        number={values.documentNumber}
        onTypeChange={change("documentType")}
        onNumberChange={change("documentNumber")}
        typeProblem={problems.get("documentType")}
        warning={
          same.document &&
          same.document.id !== holder?.id &&
          `${patientName(same.document)} tiene el mismo documento.`
        }
        numberProblem={holder ? <TakenBy holder={holder} /> : problems.get("documentNumber")}
      />
      <Field optional label="Apodo" size="half" startsRow problem={problems.get("chosenName")}>
        <Input autoComplete="off" {...text("chosenName")} />
      </Field>
      <Field optional label="Domicilio" size="half" problem={problems.get("address")}>
        <Input autoComplete="off" placeholder="Av. Colón 1234, Córdoba" {...text("address")} />
      </Field>
    </>
  );
}

/** Under the document another patient has: who, linked. */
const TakenBy = ({ holder }: { holder: PatientIdentity }) => (
  <>
    Ya es de{" "}
    <Link
      to="/pacientes/$patientId"
      params={{ patientId: holder.id }}
      className="font-medium underline underline-offset-4"
    >
      {patientName(holder)}
    </Link>
    .
  </>
);

/** Whom an admin gives a new patient to; anyone else registers them with none named. */
function EditorField(props: {
  value: string;
  onChange: (userId: string) => void;
  problem: string | undefined;
}) {
  const choices = useEditorChoices();
  return (
    <Field
      label="Editor"
      size="half"
      startsRow
      hint="El profesional que lo atiende: ve y cambia sus datos."
      problem={props.problem}
    >
      <Select
        options={choices.map(({ userId, name }) => ({ value: userId, label: name }))}
        value={props.value}
        placeholder="Elegí un profesional"
        onValueChange={props.onChange}
      />
    </Field>
  );
}
