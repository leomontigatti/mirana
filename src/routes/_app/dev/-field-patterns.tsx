import { ColorSwatch } from "#/components/color-swatch.tsx";
import { FormGrid, useAppForm } from "#/components/app-form.tsx";
import { Combobox, ComboboxInput } from "#/components/ui/combobox.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { emptyPhoneEntry } from "#/lib/phones.ts";
import { practitionerColorLabels, practitionerColors } from "#/lib/practitioner-colors.ts";

// The form kit's field patterns, drawn on `/dev/patrones`.

/** A field the form can go without, and a password, hidden until its eye shows it. */
export function PatternOptionalAndPassword() {
  const form = useAppForm({ defaultValues: { chosenName: "", password: "" } });
  return (
    <FormGrid>
      <form.AppField name="chosenName">
        {(field) => <field.TextField label="Apodo" optional />}
      </form.AppField>
      <form.AppField name="password">
        {(field) => <field.PasswordField label="Contraseña" autoComplete="new-password" />}
      </form.AppField>
    </FormGrid>
  );
}

/** Values the form shows but cannot change: muted, with a lock. */
export function PatternReadOnlyFields() {
  const form = useAppForm({
    defaultValues: { name: "Ana Gómez", documentType: "dni" },
  });
  return (
    <FormGrid>
      <form.AppField name="name">
        {(field) => <field.TextField label="Nombre" readOnly />}
      </form.AppField>
      <form.AppField name="documentType">
        {(field) => (
          <field.SelectField
            label="Tipo de documento"
            options={[{ value: "dni", label: "DNI" }]}
            readOnly
          />
        )}
      </form.AppField>
      <Field data-size="quarter">
        <FieldLabel htmlFor="pattern-read-only-room">Consultorio</FieldLabel>
        <Combobox items={["Consultorio 1"]} value="Consultorio 1" readOnly>
          <ComboboxInput id="pattern-read-only-room" className="w-full" />
        </Combobox>
      </Field>
    </FormGrid>
  );
}

export function PatternMarkedSelect() {
  const form = useAppForm({ defaultValues: { color: practitionerColors[0] } });
  const options = practitionerColors.map((color) => ({
    value: color,
    label: practitionerColorLabels[color],
    mark: <ColorSwatch color={color} />,
  }));
  return (
    <FormGrid>
      <form.AppField name="color">
        {(field) => <field.MarkedSelectField label="Color en la agenda" options={options} />}
      </form.AppField>
    </FormGrid>
  );
}

const patternTemplates = [
  { value: "confirmation", label: "Confirmación del turno", detail: "Al dar el turno" },
  { value: "reminder", label: "Recordatorio", detail: "1 día antes del turno" },
  { value: "followUp", label: "Seguimiento", detail: "1 día después del turno" },
];

/** Several records picked from a list: with picks, and with nothing to pick. */
export function PatternMultiCombobox() {
  const none: string[] = [];
  const form = useAppForm({ defaultValues: { picked: ["reminder"], none } });
  const shared = {
    emptyText: "No hay plantillas listas para enviar.",
    noMatchText: (query: string) => `Ninguna plantilla lista para enviar coincide con “${query}”.`,
    removeLabel: (name: string) => `Quitar ${name}`,
  };
  return (
    <FormGrid>
      <form.AppField name="picked">
        {(field) => (
          <field.MultiComboboxField
            label="Mensajes por WhatsApp"
            options={patternTemplates}
            {...shared}
          />
        )}
      </form.AppField>
      <form.AppField name="none">
        {(field) => <field.MultiComboboxField label="Sin opciones" options={[]} {...shared} />}
      </form.AppField>
    </FormGrid>
  );
}

/** A text with chips above it, each writing its piece of text in at the cursor. */
export function PatternTextInserts() {
  const form = useAppForm({ defaultValues: { body: "Hola , te esperamos." } });
  const inserts = {
    label: "Insertar variable",
    options: [
      { label: "Paciente", text: "{{paciente}}" },
      { label: "Fecha", text: "{{fecha}}" },
    ],
  };
  return (
    <FormGrid>
      <form.AppField name="body">
        {(field) => <field.TextareaField label="Texto" inserts={inserts} />}
      </form.AppField>
    </FormGrid>
  );
}

export function PatternFieldSizes() {
  const form = useAppForm({
    defaultValues: {
      firstName: "",
      lastName: "",
      phone: emptyPhoneEntry,
      email: "",
      address: "",
      documentType: "",
      documentNumber: "",
      note: "",
    },
  });
  return (
    <FormGrid>
      <form.AppField name="firstName">
        {(field) => <field.TextField label="Nombre (un cuarto)" />}
      </form.AppField>
      <form.AppField name="lastName">
        {(field) => <field.TextField label="Apellido (un cuarto)" />}
      </form.AppField>
      <form.AppField name="phone">
        {(field) => <field.PhoneField label="Teléfono (un cuarto)" />}
      </form.AppField>
      <form.AppField name="email">
        {(field) => <field.TextField label="Correo electrónico (la mitad)" size="half" startsRow />}
      </form.AppField>
      <form.AppField name="address">
        {(field) => <field.TextField label="Domicilio (la mitad)" size="half" />}
      </form.AppField>
      <form.AppField name="documentType">
        {(field) => (
          <field.SelectField
            label="Tipo de documento (un cuarto)"
            options={[{ value: "", label: "Sin documento" }]}
          />
        )}
      </form.AppField>
      <form.AppField name="documentNumber">
        {(field) => <field.TextField label="Número de documento (un cuarto)" />}
      </form.AppField>
      <form.AppField name="note">
        {(field) => <field.TextareaField label="Nota (todo el ancho)" />}
      </form.AppField>
    </FormGrid>
  );
}
