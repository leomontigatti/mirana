import { useFormAction } from "#/components/admin-form.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { ActionFormPage, useFormPage } from "#/components/form-page.tsx";
import type { RecordHeader } from "#/components/form-page.tsx";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { cutoffChoices, durationChoices } from "#/lib/hour-choices.ts";
import { medicalServiceInputSchema } from "#/lib/medical-services.ts";
import type { MedicalServiceFields, MedicalServiceUpdate } from "#/lib/medical-services.ts";

import { refusalMessages, tooManyRemindersText } from "#/routes/_app/prestaciones/-shared.ts";
import type { RefusalReason } from "#/routes/_app/prestaciones/-shared.ts";
import { templateOptions, tooManyReminders } from "#/routes/_app/prestaciones/-template-picks.ts";
import type { PickableTemplate } from "#/routes/_app/prestaciones/-template-picks.ts";

type ActionResult = { ok: true } | { ok: false; reason: RefusalReason };

const fieldMessages: Record<keyof MedicalServiceFields | "practitionerId", string> = {
  practitionerId: "No encontramos ese profesional.",
  name: "Ingresá el nombre.",
  durationMinutes: "Elegí la duración.",
  templateIds: "Elegí plantillas de la lista.",
  rescheduleCutoffHours: "Elegí hasta cuándo se puede reprogramar.",
  whatsappBooking: "Elegí si se puede pedir por WhatsApp.",
};

const fieldsSchema = medicalServiceInputSchema.omit({ practitionerId: true });

/** What the form saves: with WhatsApp off, its fields are left out, and an edit keeps them. */
type SavedFields = Omit<MedicalServiceUpdate, "medicalServiceId">;

export function MedicalServiceForm(props: {
  practitionerId: string;
  title: string;
  description?: string;
  initial: MedicalServiceFields;
  /** The organization's own templates, in the order their messages go. */
  templates: PickableTemplate[];
  submitLabel: string;
  creates?: boolean;
  /** On an edit: the record's status and actions. */
  record?: RecordHeader;
  onSubmit: (fields: SavedFields) => Promise<ActionResult>;
}) {
  const { initial, practitionerId, templates, onSubmit, ...shown } = props;
  const page = useFormPage({ to: "/prestaciones/$practitionerId", params: { practitionerId } });
  const action = useFormAction(refusalMessages, {
    unknownTemplate: "templateIds",
    tooManyReminders: "templateIds",
  });
  const cutoffHours = initial.rescheduleCutoffHours ?? 24;
  const whatsappOn = useWhatsappOn();

  const form = useAppForm({
    defaultValues: {
      name: initial.name,
      durationMinutes: String(initial.durationMinutes),
      templateIds: initial.templateIds ?? [],
      rescheduleCutoffHours: String(cutoffHours),
      whatsappBooking: initial.whatsappBooking ?? true,
    },
    onSubmit: async ({ value }) => {
      const fields = fieldsSchema.safeParse(
        {
          ...value,
          durationMinutes: Number(value.durationMinutes),
          rescheduleCutoffHours: Number(value.rescheduleCutoffHours),
        },
        { reportInput: true },
      );
      if (!fields.success) {
        page.showProblems(fieldProblems(fields.error.issues, messageIn(fieldMessages)));
        return;
      }
      const {
        templateIds,
        rescheduleCutoffHours: _cutoff,
        whatsappBooking: _booking,
        ...rest
      } = fields.data;
      if (whatsappOn && tooManyReminders(templates, templateIds)) {
        page.showProblems([{ field: "templateIds", message: tooManyRemindersText }]);
        return;
      }
      const saved = whatsappOn ? fields.data : rest;
      if (await action.save(() => onSubmit(saved))) {
        page.leave();
      }
    },
  });

  return (
    <ActionFormPage page={page} form={form} action={action} {...shown}>
      <form.AppField name="name">
        {(field) => <field.TextField label="Nombre" required />}
      </form.AppField>
      <form.AppField name="durationMinutes">
        {(field) => (
          <field.SelectField
            label="Duración"
            size="quarter"
            required
            options={durationChoices(initial.durationMinutes)}
          />
        )}
      </form.AppField>
      {whatsappOn && (
        <form.AppField name="templateIds">
          {(field) => (
            <field.MultiComboboxField
              label="Mensajes por WhatsApp"
              optional
              options={templateOptions(templates, field.state.value)}
              emptyText="No hay plantillas listas para enviar."
              noMatchText={(query) =>
                `Ninguna plantilla lista para enviar coincide con “${query}”.`
              }
              removeLabel={(name) => `Quitar ${name}`}
            />
          )}
        </form.AppField>
      )}
      {whatsappOn && (
        <>
          <form.AppField name="rescheduleCutoffHours">
            {(field) => (
              <field.SelectField
                label="Reprogramar hasta"
                hint="Hasta cuándo el paciente puede mover su turno con el asistente."
                size="quarter"
                startsRow
                required
                options={cutoffChoices(cutoffHours)}
              />
            )}
          </form.AppField>
          <form.AppField name="whatsappBooking">
            {(field) => (
              <field.CheckboxField
                label="Los pacientes la pueden pedir por WhatsApp"
                size="half"
                startsRow
              />
            )}
          </form.AppField>
        </>
      )}
    </ActionFormPage>
  );
}
