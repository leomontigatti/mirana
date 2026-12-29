import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import { ColorSwatch } from "#/components/color-swatch.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Checkbox, CheckboxGroup } from "#/components/ui/checkbox.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field, FieldSet } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { toast } from "#/components/ui/toast.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { parseRoles } from "#/lib/access.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { newPasswordProblem, passwordHint } from "#/lib/password-change.ts";
import { practitionerColorLabels, practitionerColors } from "#/lib/practitioner-colors.ts";
import { memberUpdateSchema, roleLabels, staffInputSchema } from "#/lib/staff.ts";
import { withEdits, withPicks } from "#/lib/with-edits.ts";
import type { PractitionerSettings, StaffMember } from "#/organization/staff.ts";
import {
  addStaffMember,
  editMember,
  getMember,
  resetStartingPassword,
} from "#/server/staff.functions.ts";

import { staffRefusals } from "#/routes/_app/personal/-refusals.ts";

// The staff's forms, each in a dialog over the page that opens it.

interface Shown {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const FormDialog = (
  props: Shown & { title: string; description?: string; children: ReactNode },
) => (
  <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent>
      <DialogHeader title={props.title} description={props.description} />
      {props.children}
    </DialogContent>
  </Dialog>
);

const roles = Object.entries(roleLabels);

const RolesField = (props: {
  value: string[];
  onChange: (value: string[]) => void;
  problem?: string;
}) => (
  <FieldSet legend="Roles" problem={props.problem}>
    <CheckboxGroup value={props.value} onValueChange={(value) => props.onChange([...value])}>
      {roles.map(([role, label]) => (
        <Checkbox key={role} value={role} aria-invalid={props.problem !== undefined || undefined}>
          {label}
        </Checkbox>
      ))}
    </CheckboxGroup>
  </FieldSet>
);

/** `Nueva persona`: once created, their page opens. */
export const NewMemberDialog = (shown: Shown) => (
  <FormDialog {...shown} title="Nueva persona">
    <NewMember onClose={() => shown.onOpenChange(false)} />
  </FormDialog>
);

function NewMember({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const refresh = useRefresh();
  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    roles: Array<string>(),
  });
  const { problems, setProblems, isSaving, save } = useSave("member-create", staffRefusals);
  const leave = useDialogForm({ values, isSaving });

  function submit() {
    const input = staffInputSchema.safeParse(values);
    const wrong = schemaProblems(staffInputSchema, values, { email: "Revisá el correo." });
    const weak = newPasswordProblem(values.password);
    if (weak) {
      wrong.set("password", weak);
    }
    if (!input.success || wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    void save(
      () => addStaffMember({ data: input.data }),
      async ({ member: { memberId } }, isHere) => {
        await refresh();
        if (isHere()) {
          onClose();
          await navigate({ to: "/personal/$memberId", params: { memberId } });
        }
      },
    );
  }

  const text = (key: "email" | "name" | "password") => ({
    value: values[key],
    onValueChange: (value: string) => setValues((held) => ({ ...held, [key]: value })),
  });
  return (
    <SaveForm
      problems={problems}
      isSaving={isSaving}
      submitLabel="Crear persona"
      onSubmit={submit}
      onCancel={() => leave(onClose)}
    >
      <Field label="Nombre" problem={problems.get("name")}>
        <Input {...text("name")} autoComplete="off" />
      </Field>
      <Field label="Correo" problem={problems.get("email")}>
        <Input
          {...text("email")}
          type="email"
          autoComplete="off"
          placeholder="nombre@ejemplo.com"
        />
      </Field>
      <Field
        label="Contraseña inicial"
        hint={`${passwordHint} La cambia al ingresar por primera vez.`}
        problem={problems.get("password")}
      >
        <PasswordInput {...text("password")} autoComplete="new-password" />
      </Field>
      <RolesField
        value={values.roles}
        onChange={(value) => setValues((held) => ({ ...held, roles: value }))}
        problem={problems.get("roles")}
      />
    </SaveForm>
  );
}

type Edited = Shown & { member: StaffMember };

export const RolesDialog = ({ member, ...shown }: Edited) => (
  <FormDialog
    {...shown}
    title={`Roles de ${member.name}`}
    description="El nombre y el correo son los de su cuenta y no se cambian desde acá."
  >
    <MemberRoles member={member} onClose={() => shown.onOpenChange(false)} />
  </FormDialog>
);

function MemberRoles({ member, onClose }: { member: StaffMember; onClose: () => void }) {
  const refresh = useRefresh();
  const [opened] = useState<string[]>(member.roles);
  const [value, setValue] = useState(opened);
  const { problems, setProblems, isSaving, save } = useSave("member-roles", staffRefusals);
  const leave = useDialogForm({ values: value.toSorted(), isSaving });

  function submit() {
    const { memberId } = member;
    const wrong = schemaProblems(memberUpdateSchema, { memberId, roles: value });
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    // Nothing picked, nothing sent: someone else may have changed them meanwhile.
    if (value.toSorted().join() === opened.toSorted().join()) {
      onClose();
      return;
    }
    void save(
      async () => {
        const now = await getMember({ data: { memberId } });
        if (!now.ok) {
          return now;
        }
        const roles = parseRoles(withPicks(opened, value, now.member.roles).join(","));
        return editMember({ data: { memberId, roles } });
      },
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  return (
    <SaveForm
      problems={problems}
      isSaving={isSaving}
      submitLabel="Guardar cambios"
      onSubmit={submit}
      onCancel={() => leave(onClose)}
    >
      <RolesField value={value} onChange={setValue} problem={problems.get("roles")} />
    </SaveForm>
  );
}

const colors = practitionerColors.map((color) => ({
  value: color,
  label: practitionerColorLabels[color],
  mark: <ColorSwatch color={color} />,
}));

/** What a practitioner sets up of how they work: only for who is one now. */
export const PractitionerDialog = ({
  member,
  settings,
  ...shown
}: Edited & { settings: PractitionerSettings }) => (
  <FormDialog {...shown} title={`Datos profesionales de ${member.name}`}>
    <PractitionerForm
      memberId={member.memberId}
      settings={settings}
      onClose={() => shown.onOpenChange(false)}
    />
  </FormDialog>
);

/** The settings as the form holds them: no specialty is empty, and the interval is as typed. */
const settingsValues = (settings: PractitionerSettings) => ({
  ...settings,
  specialty: settings.specialty ?? "",
  gridMinutes: String(settings.gridMinutes),
});

function PractitionerForm(props: {
  memberId: string;
  settings: PractitionerSettings;
  onClose: () => void;
}) {
  const { memberId, settings, onClose } = props;
  const refresh = useRefresh();
  const [opened] = useState(() => settingsValues(settings));
  const [values, setValues] = useState(opened);
  const { problems, setProblems, isSaving, save } = useSave("member-settings", staffRefusals);
  const leave = useDialogForm({ values, isSaving });
  const change = (next: Partial<typeof values>) => setValues((held) => ({ ...held, ...next }));

  function submit() {
    // An empty interval is one not given, not a zero.
    const gridMinutes = values.gridMinutes.trim() ? Number(values.gridMinutes) : undefined;
    const wrong = schemaProblems(
      memberUpdateSchema,
      { memberId, practitioner: { ...values, gridMinutes } },
      { gridMinutes: "De 5 a 120." },
    );
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    if (JSON.stringify(values) === JSON.stringify(opened)) {
      onClose();
      return;
    }
    void save(
      async () => {
        const now = await getMember({ data: { memberId } });
        if (!now.ok) {
          return now;
        }
        const latest = now.member.practitioner ?? settings;
        const written = withEdits(opened, values, settingsValues(latest));
        const practitioner = { ...written, gridMinutes: Number(written.gridMinutes) };
        return editMember({ data: { memberId, practitioner } });
      },
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  return (
    <SaveForm
      problems={problems}
      isSaving={isSaving}
      submitLabel="Guardar cambios"
      onSubmit={submit}
      onCancel={() => leave(onClose)}
    >
      <Field label="Nombre a mostrar" problem={problems.get("displayName")}>
        <Input
          value={values.displayName}
          onValueChange={(displayName) => change({ displayName })}
          autoComplete="off"
        />
      </Field>
      <Field label="Especialidad" optional problem={problems.get("specialty")}>
        <Input value={values.specialty} onValueChange={(specialty) => change({ specialty })} />
      </Field>
      <Field
        label="Intervalo de turnos (minutos)"
        hint="Los horarios libres empiezan cada tantos minutos, contados desde la medianoche."
        problem={problems.get("gridMinutes")}
      >
        <Input
          inputMode="numeric"
          value={values.gridMinutes}
          onValueChange={(gridMinutes) => change({ gridMinutes })}
        />
      </Field>
      <Field label="Color en la agenda">
        <Select
          options={colors}
          value={values.color}
          onValueChange={(color) => {
            if (isOneOf(practitionerColors, color)) {
              change({ color });
            }
          }}
        />
      </Field>
      <Checkbox
        checked={values.keepsClinicalRecords}
        onCheckedChange={(keepsClinicalRecords) => change({ keepsClinicalRecords })}
      >
        Lleva historias clínicas
      </Checkbox>
    </SaveForm>
  );
}

export const StartingPasswordDialog = ({ member, ...shown }: Edited) => (
  <FormDialog
    {...shown}
    title="Asignar contraseña inicial"
    description={`Reemplaza la contraseña actual de ${member.name}, que la cambia al ingresar.`}
  >
    <StartingPassword memberId={member.memberId} onClose={() => shown.onOpenChange(false)} />
  </FormDialog>
);

function StartingPassword({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const { problems, setProblems, isSaving, save } = useSave("starting-password", staffRefusals);
  const leave = useDialogForm({ values: password, isSaving });

  function submit() {
    const problem = newPasswordProblem(password);
    if (problem) {
      setProblems(new Map([["password", problem]]));
      return;
    }
    void save(
      () => resetStartingPassword({ data: { memberId, password } }),
      () => {
        onClose();
        toast.success("Contraseña asignada");
      },
    );
  }

  return (
    <SaveForm
      problems={problems}
      isSaving={isSaving}
      submitLabel="Asignar contraseña"
      onSubmit={submit}
      onCancel={() => leave(onClose)}
    >
      <Field label="Contraseña inicial" hint={passwordHint} problem={problems.get("password")}>
        <PasswordInput value={password} onValueChange={setPassword} autoComplete="new-password" />
      </Field>
    </SaveForm>
  );
}
