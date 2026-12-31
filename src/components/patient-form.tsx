import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import { useReducer } from "react";
import type * as z from "zod";

import { useAppForm } from "#/components/app-form.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import type { FieldProblem } from "#/components/form-problems.ts";
import { DocumentTakenAlert, DuplicateWarning } from "#/components/patient-duplicates.tsx";
import { initialSaveState, saveReducer } from "#/components/patient-save.ts";
import { phoneMessages } from "#/components/phone-field.tsx";
import { patientSearchQueries } from "#/components/patient-search.ts";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import type { RefusalState, SaveResult } from "#/components/patient-save.ts";
import { documentNumberPlaceholder, documentTypeOptions } from "#/components/person-form.ts";
import { useEditorChoices, useNamesEditor } from "#/hooks/use-editor-choices.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { patientInputSchema } from "#/lib/patients.ts";
import type {
  DocumentType,
  DuplicateConfirmation,
  FirstEditor,
  PatientInput,
} from "#/lib/patients.ts";
import { emptyPhoneEntry } from "#/lib/phones.ts";
import { addPatient } from "#/server/patients.functions.ts";
import type { Patient, PatientIdentity } from "#/organization/patients.ts";

// The patient's registration from a booking, on the old kit until the agenda leaves it;
// everywhere else it is `patient-dialog.tsx`.

/**
 * The submit step of the registration. `send` saves the input;
 * a likely duplicate holds it back until `confirm` sends it again, confirmed.
 * Reloads the route's data and the patient searches, and calls `onSaved` once it is saved.
 */
function usePatientSave<I extends object>(
  send: (input: I & DuplicateConfirmation) => Promise<SaveResult>,
  onSaved: (patient: Patient) => void,
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  const [state, dispatch] = useReducer(saveReducer<I>, undefined, initialSaveState<I>);

  async function save(next: I, confirmDuplicates: boolean) {
    dispatch({ type: "sent", input: next });
    let result: SaveResult | null;
    try {
      result = await serverAnswer("patient-save", shownPath(router), () =>
        send({ ...next, confirmDuplicates }),
      );
      if (result?.ok) {
        await Promise.all([
          refresh(),
          queryClient.invalidateQueries({ queryKey: patientSearchQueries }),
        ]);
      }
    } finally {
      dispatch({ type: "settled" });
    }
    if (!result) {
      return;
    }
    if (!result.ok) {
      dispatch({ type: "refused", result });
      return;
    }
    onSaved(result.patient);
  }

  return {
    ...state,
    submit: (next: I) => save(next, false),
    confirm: async () => {
      if (state.input) {
        await save(state.input, true);
      }
    },
    dismiss: () => dispatch({ type: "dismissed" }),
  };
}

/** What a save refused, and the number field a taken document marks. */
export function patientRefusals(save: RefusalState): FieldProblem[] {
  const refusals: FieldProblem[] = save.error ? [{ field: "", message: save.error }] : [];
  return save.holder
    ? [...refusals, { field: "documentNumber", message: documentTaken }]
    : refusals;
}

/** The document refusal and the duplicate warning of a patient form. */
export function PatientSaveFeedback(props: {
  save: RefusalState & { pending: boolean; confirm: () => Promise<void>; dismiss: () => void };
  confirmLabel: string;
  onUse: (patient: PatientIdentity) => void;
}) {
  const { save } = props;
  return (
    <>
      <DocumentTakenAlert holder={save.holder} />
      <DuplicateWarning
        candidates={save.candidates}
        confirmLabel={props.confirmLabel}
        pending={save.pending}
        onUse={props.onUse}
        onConfirm={() => void save.confirm()}
        onCancel={save.dismiss}
      />
    </>
  );
}

const documentTaken = "Ese documento ya está registrado.";

const fieldMessages = {
  firstName: "Ingresá el nombre.",
  lastName: "Ingresá el apellido.",
  chosenName: "El apodo es demasiado largo.",
  documentType: "Elegí el tipo de documento.",
  documentNumber: "El número de documento es demasiado largo.",
  birthDate: "La fecha de nacimiento no es válida.",
  address: "El domicilio es demasiado largo.",
  editorId: "Elegí el profesional que lo atiende.",
};

// The refusals a schema reports as the issue's message rather than by field.
const refusalMessages = new Map(
  Object.entries({
    ...phoneMessages,
    documentIncomplete: "Elegí el tipo de documento e ingresá su número.",
    invalidDni: "El DNI tiene que ser un número, con o sin puntos.",
    futureBirthDate: "La fecha de nacimiento no puede ser futura.",
    birthDateTooOld: "La fecha de nacimiento no puede ser de hace más de 100 años.",
  }),
);

/** The copy for a field: the phone and the document carry their own. */
const patientMessage = (issue: z.core.$ZodIssue) =>
  refusalMessages.get(issue.message) ?? messageIn(fieldMessages)(issue);

const noPatient = {
  firstName: "",
  lastName: "",
  phone: emptyPhoneEntry,
  chosenName: "",
  documentType: "",
  documentNumber: "",
  birthDate: "",
  address: "",
};

/**
 * A new patient's form. `onSubmit` gets the input as typed, the empty document type
 * as none: the schema, on both sides, checks it; and the first editor an admin
 * picks when registering (`FirstEditorField`), empty for anyone else.
 */
function usePatientForm(onSubmit: (input: PatientInput, editorId: string) => Promise<void>) {
  return useAppForm({
    defaultValues: { ...noPatient, editorId: "" },
    onSubmit: ({ value: { editorId, ...value } }) =>
      onSubmit(
        { ...value, documentType: (value.documentType || null) as DocumentType | null },
        editorId,
      ),
  });
}

/** The registration inputs, in rows of a `FormGrid`: the names; the chosen name and the birth date; the document; the address and the phone. */
export const PatientFields = ({ form }: { form: PatientForm }) => (
  <>
    <GeneralFields form={form} />
    <ContactFields form={form} />
  </>
);

type PatientForm = ReturnType<typeof usePatientForm>;

function NameFields({ form }: { form: PatientForm }) {
  return (
    <>
      <form.AppField name="firstName">
        {(field) => <field.TextField label="Nombre" size="half" required />}
      </form.AppField>
      <form.AppField name="lastName">
        {(field) => <field.TextField label="Apellido" size="half" required />}
      </form.AppField>
    </>
  );
}

/** The names; the chosen name and the birth date; the document. */
function GeneralFields({ form }: { form: PatientForm }) {
  const documentType = useStore(form.store, (state) => state.values.documentType);
  return (
    <>
      <NameFields form={form} />
      <form.AppField name="chosenName">
        {(field) => <field.TextField label="Apodo" size="half" startsRow optional />}
      </form.AppField>
      <form.AppField name="birthDate">
        {(field) => <field.DateField label="Fecha de nacimiento" size="half" optional />}
      </form.AppField>
      <form.AppField name="documentType">
        {(field) => (
          <field.SelectField
            label="Tipo de documento"
            optional
            size="half"
            startsRow
            options={documentTypeOptions}
          />
        )}
      </form.AppField>
      <form.AppField name="documentNumber">
        {(field) => (
          <field.TextField
            label="Número de documento"
            optional
            size="half"
            placeholder={documentNumberPlaceholder(documentType)}
          />
        )}
      </form.AppField>
    </>
  );
}

/** The address and the phone. */
function ContactFields({ form }: { form: PatientForm }) {
  return (
    <>
      <form.AppField name="address">
        {(field) => (
          <field.TextField
            label="Domicilio"
            size="half"
            startsRow
            optional
            placeholder="Av. Colón 1234, Córdoba"
          />
        )}
      </form.AppField>
      <form.AppField name="phone">
        {(field) => <field.PhoneField label="Teléfono" required size="half" />}
      </form.AppField>
    </>
  );
}

/**
 * The submit step of registering a patient, for its page and for the booking's
 * dialog. An admin names the first editor; anyone else registers with none named.
 */
export function usePatientRegistration(
  onRegistered: (patient: PatientIdentity) => void,
  showProblems: (problems: FieldProblem[]) => void,
) {
  const namesEditor = useNamesEditor();
  const save = usePatientSave(
    (data: PatientInput & DuplicateConfirmation & FirstEditor) => addPatient({ data }),
    onRegistered,
  );
  const form = usePatientForm(async (raw, editorId) => {
    const problems = registrationProblems(raw, namesEditor && !editorId);
    if (problems.length > 0) {
      showProblems(problems);
      return;
    }
    await save.submit(namesEditor ? { ...raw, editorId } : raw);
  });

  return { save, form };
}

/** What a registration's fields refuse, and the first editor when it lacks one it needs. */
function registrationProblems(raw: PatientInput, lacksEditor: boolean): FieldProblem[] {
  const parsed = patientInputSchema.safeParse(raw, { reportInput: true });
  const problems = parsed.success ? [] : fieldProblems(parsed.error.issues, patientMessage);
  return lacksEditor
    ? [...problems, { field: "editorId", message: fieldMessages.editorId }]
    : problems;
}

/** For an admin registering a patient, the practitioner who keeps them: their first editor. */
export function FirstEditorField({ form }: { form: PatientForm }) {
  const namesEditor = useNamesEditor();
  if (!namesEditor) {
    return null;
  }
  return <FirstEditorSelect form={form} />;
}

function FirstEditorSelect({ form }: { form: PatientForm }) {
  const choices = useEditorChoices();
  return (
    <form.AppField name="editorId">
      {(field) => (
        <field.SelectField
          label="Editor"
          hint="El profesional que lo atiende: ve y cambia sus datos."
          required
          placeholder="Elegí uno"
          size="half"
          startsRow
          options={choices.map((choice) => ({ value: choice.userId, label: choice.name }))}
        />
      )}
    </form.AppField>
  );
}
