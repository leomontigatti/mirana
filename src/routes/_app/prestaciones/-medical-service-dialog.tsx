import { useState } from "react";

import { ArchiveButton, RecordTitle } from "#/components/archived.tsx";
import { DialogQuestion } from "#/components/dialog-question.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { MultiCombobox } from "#/components/ui/combobox.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useArchivableForm } from "#/hooks/use-archivable-form.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { cutoffChoices, durationChoices } from "#/lib/hour-choices.ts";
import { maxReminders, medicalServiceInputSchema } from "#/lib/medical-services.ts";
import type { MedicalServiceUpdate } from "#/lib/medical-services.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { MedicalService } from "#/organization/medical-services.ts";
import {
  addMedicalService,
  changeMedicalServiceActive,
  editMedicalService,
  getMedicalServices,
} from "#/server/medical-services.functions.ts";

import { templateOptions, tooManyReminders } from "#/routes/_app/prestaciones/-template-picks.ts";
import type { PickableTemplate } from "#/routes/_app/prestaciones/-template-picks.ts";

const tooManyText = `Elegí hasta ${maxReminders} que vayan antes del turno.`;

const refusals = {
  ...commonRefusals,
  forbidden: {
    text: "Solo un administrador o el propio profesional pueden cambiar sus prestaciones.",
  },
  notFound: { text: "Ya no encontramos esta prestación." },
  changed: { text: "Alguien la cambió mientras tanto. Cerrá y volvé a abrirla." },
  practitionerInactive: {
    text: "El profesional está archivado: no se le pueden cargar prestaciones.",
  },
  unknownTemplate: { field: "templateIds", text: "Una plantilla ya no existe. Quitala." },
  tooManyReminders: { field: "templateIds", text: tooManyText },
};

interface Edited {
  practitionerId: string;
  /** The organization's own templates, in the order their messages go. */
  templates: PickableTemplate[];
  /** As listed, or `null` for a new one. */
  medicalService: MedicalService | null;
}

/** A medical service: its data, what it sends by WhatsApp, and `Archivar` or `Restaurar`. */
export const MedicalServiceDialog = ({
  open,
  onOpenChange,
  ...edited
}: Edited & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <MedicalServiceForm
        key={edited.medicalService?.id}
        {...edited}
        onClose={() => onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
);

/** With WhatsApp off its fields are left out, and an edit keeps them. */
type SavedFields = Omit<MedicalServiceUpdate, "medicalServiceId">;

async function saveMedicalService(
  { practitionerId, medicalService }: Omit<Edited, "templates">,
  data: SavedFields,
) {
  if (!medicalService) {
    return addMedicalService({ data: { ...data, practitionerId } });
  }
  const now = await getMedicalServices({ data: { practitionerId, includeInactive: true } });
  if (!now.ok) {
    return now;
  }
  return (
    changedMeanwhile(medicalService, now.medicalServices) ??
    editMedicalService({ data: { ...data, medicalServiceId: medicalService.id } })
  );
}

const fieldsSchema = medicalServiceInputSchema.omit({ practitionerId: true });

const newValues = {
  name: "",
  durationMinutes: 30,
  templateIds: Array<string>(),
  rescheduleCutoffHours: 24,
  whatsappBooking: true,
};

type Values = typeof newValues;

/** As listed, with its templates in the order their messages go. */
function valuesOf(
  { id: _id, active: _active, ...values }: MedicalService,
  templates: PickableTemplate[],
): Values {
  const place = (id: string) => templates.findIndex((template) => template.id === id);
  return {
    ...values,
    templateIds: values.templateIds.toSorted((one, other) => place(one) - place(other)),
  };
}

const ArchivedAlert = () => (
  <Alert variant="info" role="status">
    <AlertTitle>Prestación archivada</AlertTitle>
    <AlertDescription>No se pueden dar turnos con ella.</AlertDescription>
  </Alert>
);

function MedicalServiceForm(props: Edited & { onClose: () => void }) {
  const { practitionerId, templates, medicalService, onClose } = props;
  const isWhatsappOn = useWhatsappOn();
  const [opened] = useState(() =>
    medicalService ? valuesOf(medicalService, templates) : newValues,
  );
  const [values, setValues] = useState(opened);
  const change = (next: Partial<Values>) => setValues((held) => ({ ...held, ...next }));
  const form = useArchivableForm({ tag: "medical-service", refusals, values, onClose });

  function submit() {
    const wrong = schemaProblems(fieldsSchema, values);
    if (isWhatsappOn && tooManyReminders(templates, values.templateIds)) {
      wrong.set("templateIds", tooManyText);
    }
    const { name, durationMinutes } = values;
    form.submit(wrong, () =>
      saveMedicalService(
        { practitionerId, medicalService },
        isWhatsappOn ? values : { name, durationMinutes },
      ),
    );
  }

  return (
    <DialogQuestion question={form.question} onCancel={form.drop}>
      <DialogHeader
        title={<RecordTitle record={medicalService} ending="a" createLabel="Nueva prestación" />}
      />
      {medicalService?.active === false && <ArchivedAlert />}
      <SaveForm
        problems={form.problems}
        isSaving={form.isSaving}
        isBusy={form.isArchiving}
        submitLabel={medicalService ? "Guardar cambios" : "Crear prestación"}
        onSubmit={submit}
        onCancel={form.cancel}
        aside={
          medicalService && (
            <ArchiveButton
              active={medicalService.active}
              pending={form.isArchiving}
              disabled={form.isSaving}
              onChange={(active) =>
                void form.setActive({
                  name: medicalService.name,
                  active,
                  change: () =>
                    changeMedicalServiceActive({ data: { id: medicalService.id, active } }),
                })
              }
            />
          )
        }
      >
        <Field label="Nombre" problem={form.problems.get("name")}>
          <Input
            value={values.name}
            onValueChange={(name) => change({ name })}
            autoComplete="off"
          />
        </Field>
        <Field label="Duración" problem={form.problems.get("durationMinutes")}>
          <Select
            options={durationChoices(opened.durationMinutes)}
            value={String(values.durationMinutes)}
            onValueChange={(minutes) => change({ durationMinutes: Number(minutes) })}
          />
        </Field>
        {isWhatsappOn && (
          <WhatsappFields
            values={values}
            opened={opened}
            templates={templates}
            problems={form.problems}
            onChange={change}
          />
        )}
      </SaveForm>
    </DialogQuestion>
  );
}

function WhatsappFields(props: {
  values: Values;
  opened: Values;
  templates: PickableTemplate[];
  problems: Problems;
  onChange: (next: Partial<Values>) => void;
}) {
  const { values, onChange } = props;
  return (
    <>
      <Field label="Mensajes por WhatsApp" optional problem={props.problems.get("templateIds")}>
        <MultiCombobox
          options={templateOptions(props.templates, values.templateIds)}
          value={values.templateIds}
          emptyText="Ninguna plantilla lista para enviar."
          onValueChange={(templateIds) => onChange({ templateIds })}
        />
      </Field>
      <Field
        label="Reprogramar hasta"
        hint="Hasta cuándo el paciente puede mover su turno con el asistente."
      >
        <Select
          options={cutoffChoices(props.opened.rescheduleCutoffHours)}
          value={String(values.rescheduleCutoffHours)}
          onValueChange={(hours) => onChange({ rescheduleCutoffHours: Number(hours) })}
        />
      </Field>
      <Checkbox
        checked={values.whatsappBooking}
        onCheckedChange={(whatsappBooking) => onChange({ whatsappBooking })}
      >
        Los pacientes la pueden pedir por WhatsApp
      </Checkbox>
    </>
  );
}
