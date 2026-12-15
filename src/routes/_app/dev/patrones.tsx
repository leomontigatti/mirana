import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { BuildingIcon, CalendarXIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { DataTable, NoMatches, RowName, useClientDataTable } from "#/components/data-table.tsx";
import type { DataTableColumn } from "#/components/data-table.tsx";
import { EmptyState, EmptyStateLink } from "#/components/empty-state.tsx";
import { FilterBar } from "#/components/filter-bar.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { requiredMessage } from "#/components/form-problems.ts";
import { ArchivedAlert, ArchivedBadge, activeRecord } from "#/components/admin-form.tsx";
import { CreateButton, FormPage, useFormPage } from "#/components/form-page.tsx";
import type { RecordHeader } from "#/components/form-page.tsx";
import { TopBarSlotsContext } from "#/components/page-header.tsx";
import { MorePatientMatches } from "#/components/patient-search-more.tsx";
import { EntryForm } from "#/components/range-entry.tsx";
import { Detail, RecordSection } from "#/components/record-section.tsx";
import { showSaveFailed } from "#/components/save-failure.ts";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import type { AlertVariant } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { MessageGroup } from "#/components/ui/message.tsx";
import { WhatsappBubble, WhatsappChat } from "#/components/whatsapp-bubble.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { WhatsappStatus } from "#/components/whatsapp-status.tsx";
import {
  PatternOptionalAndPassword,
  PatternReadOnlyFields,
  PatternMarkedSelect,
  PatternMultiCombobox,
  PatternTextInserts,
  PatternFieldSizes,
} from "#/routes/_app/dev/-field-patterns.tsx";
import { ChatMessage } from "#/routes/_app/conversaciones/-chat-message.tsx";

// Each pattern of docs/agents/style-guide.md, drawn once, so an agent or a
// reviewer can compare a screen with it. Only `pnpm dev` serves this page.
export const Route = createFileRoute("/_app/dev/patrones")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw notFound();
    }
  },
  head: () => ({ meta: [{ title: "Patrones · mirana" }] }),
  component: Patterns,
});

function Pattern(props: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`flex flex-col gap-4 ${props.wide ? "" : "max-w-xl"}`}>
      <h2 className="text-lg font-semibold">{props.title}</h2>
      {/* Several forms share this page: each keeps its status and actions beside it. */}
      <TopBarSlotsContext.Provider value="inline">{props.children}</TopBarSlotsContext.Provider>
    </section>
  );
}

const patternColumns: DataTableColumn<{ id: string; name: string; insurer: string }>[] = [
  { id: "name", header: "Nombre", cell: (row) => <RowName name={row.name} /> },
  { id: "insurer", header: "Obra social", cell: (row) => row.insurer },
];

const patternRows = [
  { id: "1", name: "Ana Gómez", insurer: "Particular" },
  { id: "2", name: "Juan Pérez", insurer: "OSDE" },
];

const stateNames: Record<AlertVariant, string> = {
  destructive: "de error",
  warning: "de advertencia",
  info: "informativo",
  success: "de éxito",
};

const statePatterns: {
  variant: AlertVariant;
  badge: string;
  title: string;
  description: string;
}[] = [
  {
    variant: "destructive",
    badge: "Ausente",
    title: "Hay un problema",
    description: "No pudimos guardar los cambios.",
  },
  {
    variant: "warning",
    badge: "Incompleto",
    title: "Paciente incompleto",
    description: "Falta la fecha de nacimiento.",
  },
  {
    variant: "info",
    badge: "Sin WhatsApp",
    title: "No recibe mensajes por WhatsApp",
    description: "No se le envían recordatorios ni avisos de sus turnos.",
  },
  {
    variant: "success",
    badge: "Aceptada",
    title: "Listo",
    description: "La contraseña inicial quedó asignada.",
  },
];

function PatternStates() {
  const [archived, setArchived] = useState(true);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">Atendido</Badge>
        <Badge variant="outline">Menor de edad</Badge>
        <ArchivedBadge active={!archived} ending="o" />
        {statePatterns.map((state) => (
          <Badge key={state.variant} variant={state.variant}>
            {state.badge}
          </Badge>
        ))}
      </div>
      {archived && (
        <ArchivedAlert
          notice={{
            title: "Paciente archivado",
            consequence: "No aparece en las listas ni se le pueden dar turnos.",
          }}
          ending="o"
          onRestore={() => {
            setArchived(false);
            toast.add({ title: "Paciente restaurado", type: "success" });
          }}
        />
      )}
      {statePatterns.map((state) => (
        <Alert key={state.variant} variant={state.variant}>
          <AlertTitle>{state.title}</AlertTitle>
          <AlertDescription>{state.description}</AlertDescription>
        </Alert>
      ))}
      <div className="flex flex-wrap gap-2">
        {statePatterns.map((state) => (
          <Button
            key={state.variant}
            variant="outline"
            onClick={() =>
              toast.add({ title: state.title, description: state.description, type: state.variant })
            }
          >
            Aviso {stateNames[state.variant]}
          </Button>
        ))}
      </div>
    </div>
  );
}

function PatternTable() {
  const { table, pager, query, setQuery } = useClientDataTable({
    rows: patternRows,
    columns: patternColumns,
    getRowId: (row) => row.id,
    searchText: (row) => row.name,
  });
  return (
    <DataTable
      table={table}
      pager={pager}
      search={{
        value: query,
        onChange: setQuery,
        label: "Buscar paciente",
        placeholder: "Buscar por nombre",
      }}
      empty={<NoMatches icon={UsersIcon} />}
    />
  );
}

/** A short fixed list: no search, only the rows and their count. */
function PatternFixedTable() {
  const { table, pager } = useClientDataTable({
    rows: patternRows,
    columns: patternColumns,
    getRowId: (row) => row.id,
  });
  return <DataTable table={table} pager={pager} empty={null} />;
}

/** A page of settings: one section per setting, each with its own form page or link. */
function PatternSettings() {
  return (
    <div className="flex flex-col gap-6">
      <RecordSection
        title="Devolución al asistente"
        action={
          <Button variant="outline" size="sm">
            Editar
          </Button>
        }
      >
        <dl>
          <Detail label="Vuelve al asistente después de" value="4 horas" />
        </dl>
      </RecordSection>
      <RecordSection
        title="Prueba del asistente"
        action={
          <Button variant="outline" size="sm">
            Probar
          </Button>
        }
      >
        <p className="text-muted-foreground text-sm">
          Escribí como un paciente y mirá qué responde el asistente.
        </p>
      </RecordSection>
    </div>
  );
}

function PatternFilters() {
  const [practitioner, setPractitioner] = useState<string | null>("laura");
  return (
    <FilterBar
      groups={[
        {
          id: "room",
          label: "Consultorio",
          icon: BuildingIcon,
          required: true,
          value: "room-1",
          options: [{ value: "room-1", label: "Consultorio 1", section: "Sede Centro" }],
        },
        {
          id: "practitioner",
          label: "Profesional",
          icon: UserRoundIcon,
          value: practitioner,
          options: [
            { value: "laura", label: "Dra. Laura Díaz" },
            { value: "pablo", label: "Dr. Pablo Ruiz" },
          ],
        },
      ]}
      onPick={(_, value) => setPractitioner(value)}
      onRemove={() => setPractitioner(null)}
    />
  );
}

function PatternFormPage(props: { record?: RecordHeader }) {
  const page = useFormPage({ to: "/dev/patrones" });
  const form = useAppForm({
    defaultValues: { service: "" },
    onSubmit: () => page.showProblems([{ field: "service", message: requiredMessage }]),
  });
  return (
    <FormPage
      page={page}
      form={form}
      submitLabel={props.record ? "Guardar" : "Crear prestación"}
      creates={!props.record}
      record={props.record}
      pending={false}
      onClear={() => undefined}
    >
      <form.AppField name="service">{(field) => <field.TextField label="Nombre" />}</form.AppField>
    </FormPage>
  );
}

/** An edit page that is its record's only page: its status and toggle beside the title. */
function PatternRecordFormPage() {
  const [active, setActive] = useState(true);
  return (
    <PatternFormPage
      record={activeRecord({
        active,
        ending: "a",
        archived: {
          title: "Sede archivada",
          consequence: "No aparece en las listas, y no se dan turnos en sus consultorios.",
        },
        toggle: { pending: false, error: null },
        onChange: setActive,
      })}
    />
  );
}

/** A delete beside the title: it asks first; here it is refused, so the page stays. */
function PatternDeletionFormPage() {
  return (
    <EntryForm
      back={{ to: "/dev/patrones" }}
      subject="closure"
      initial={{ kind: "days", firstDate: "2026-12-24", lastDate: "2026-12-25" }}
      submitLabel="Guardar"
      messages={{ example: "Es un ejemplo: no se elimina nada." }}
      deletion={{
        question: "¿Eliminar este cierre?",
        notice: "El cierre se borra y no se puede recuperar.",
        onDelete: () => Promise.resolve({ ok: false, reason: "example" as const }),
      }}
      onSubmit={() => Promise.resolve({ ok: false, reason: "example" as const })}
    />
  );
}

/** A save that sends appointments to the list asks first, with two answers; here each is refused. */
function PatternQuestionFormPage() {
  return (
    <EntryForm
      back={{ to: "/dev/patrones" }}
      subject="closure"
      initial={{ kind: "days", firstDate: "2026-12-24", lastDate: "2026-12-25" }}
      submitLabel="Crear cierre"
      creates
      messages={{ example: "Es un ejemplo: no se guarda nada." }}
      onSubmit={(_, notice) =>
        Promise.resolve(
          notice.tellPatients === undefined
            ? ({ ok: false, reason: "affectsAppointments", affected: 2 } as const)
            : ({ ok: false, reason: "example" } as const),
        )
      }
    />
  );
}

function Patterns() {
  return (
    <div className="flex flex-col gap-8">
      <Pattern title="Página de formulario">
        <PatternFormPage />
      </Pattern>
      <Pattern title="Edición de un registro sin página propia">
        <PatternRecordFormPage />
        <PatternDeletionFormPage />
      </Pattern>
      <Pattern title="Guardado que pregunta, con dos respuestas">
        <PatternQuestionFormPage />
      </Pattern>
      <Pattern title="Sección de un registro">
        <RecordSection
          title="Datos"
          action={
            <Button variant="outline" size="sm">
              Editar
            </Button>
          }
        >
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="Nombre" value="Ana Gómez" />
            <Detail label="Domicilio" value={null} />
          </dl>
        </RecordSection>
      </Pattern>
      <Pattern title="Página de configuración">
        <PatternSettings />
      </Pattern>
      <Pattern title="Estados: insignias, alertas y avisos">
        <PatternStates />
      </Pattern>
      <Pattern title="Campo">
        <Field>
          <FieldLabel htmlFor="pattern-name">Nombre</FieldLabel>
          <Input id="pattern-name" />
        </Field>
      </Pattern>
      <Pattern title="Campo con ayuda">
        <Field>
          <FieldLabel htmlFor="pattern-relationship">Relación</FieldLabel>
          <Input id="pattern-relationship" aria-describedby="pattern-relationship-hint" />
          <FieldDescription id="pattern-relationship-hint">
            Por ejemplo: madre, padre, tutora.
          </FieldDescription>
        </Field>
      </Pattern>
      <Pattern title="Campo opcional y contraseña" wide>
        <PatternOptionalAndPassword />
      </Pattern>
      <Pattern title="Campos de solo lectura" wide>
        <PatternReadOnlyFields />
      </Pattern>
      <Pattern title="Campos por tamaño" wide>
        <PatternFieldSizes />
      </Pattern>
      <Pattern title="Lista con marcas">
        <PatternMarkedSelect />
      </Pattern>
      <Pattern title="Varios registros de una lista">
        <PatternMultiCombobox />
      </Pattern>
      <Pattern title="Texto con variables para insertar">
        <PatternTextInserts />
      </Pattern>
      <Pattern title="Filtros">
        <div className="flex flex-wrap items-center gap-2">
          <PatternFilters />
        </div>
      </Pattern>
      <Pattern title="Tabla">
        <PatternTable />
      </Pattern>
      <Pattern title="Lista fija, sin búsqueda">
        <PatternFixedTable />
      </Pattern>
      <Pattern title="Búsqueda de pacientes con más coincidencias">
        <MorePatientMatches
          search={{
            searching: true,
            waiting: false,
            found: { ok: true, patients: Array.from({ length: 20 }), more: true },
            failed: false,
          }}
        />
      </Pattern>
      <Pattern title="Sin datos">
        <EmptyState
          icon={BuildingIcon}
          title="Sin obras sociales"
          description="Todavía no hay obras sociales. Empezá creando la primera."
        >
          <CreateButton link={<Link to="/obras-sociales/nueva" />}>Nueva obra social</CreateButton>
        </EmptyState>
      </Pattern>
      <Pattern title="Sin datos activos">
        <EmptyState
          icon={BuildingIcon}
          title="Sin obras sociales activas"
          description="No hay obras sociales activas. Empezá creando una, o mirá las archivadas."
        >
          <CreateButton link={<Link to="/obras-sociales/nueva" />}>Nueva obra social</CreateButton>
          <EmptyStateLink
            variant="outline"
            link={<Link to="/obras-sociales" search={{ archivadas: true }} />}
          >
            Ver archivadas
          </EmptyStateLink>
        </EmptyState>
      </Pattern>
      <Pattern title="Sin datos, sin permiso para agregar">
        <EmptyState
          icon={CalendarXIcon}
          title="Sin cierres"
          description="Todavía no hay cierres."
        />
      </Pattern>
      <Pattern title="Búsqueda sin resultados">
        <NoMatches icon={UsersIcon} />
      </Pattern>
      <Pattern title="Aviso de un guardado que falló">
        <Button variant="outline" className="w-fit" onClick={showSaveFailed}>
          Mostrar el aviso
        </Button>
      </Pattern>
      <Pattern title="Casilla">
        <Field orientation="horizontal" className="w-fit">
          <Checkbox id="pattern-records" />
          <FieldLabel htmlFor="pattern-records">Lleva historias clínicas</FieldLabel>
        </Field>
      </Pattern>
      <Pattern title="Grupo de casillas">
        <FieldSet>
          <FieldLegend variant="label">Roles</FieldLegend>
          <FieldGroup data-slot="checkbox-group">
            <Field orientation="horizontal" className="w-fit">
              <Checkbox id="pattern-reception" />
              <FieldLabel htmlFor="pattern-reception">Recepción</FieldLabel>
            </Field>
            <Field orientation="horizontal" className="w-fit">
              <Checkbox id="pattern-practitioner-role" />
              <FieldLabel htmlFor="pattern-practitioner-role">Profesional</FieldLabel>
            </Field>
          </FieldGroup>
        </FieldSet>
      </Pattern>
      <Pattern title="Mensaje de WhatsApp">
        <WhatsappChat label="Así lo lee el paciente">
          <WhatsappBubble>
            {
              "Hola Lucía, tu turno es el jueves 12 de noviembre a las 10:30.\n\nConsultorios Prueba"
            }
          </WhatsappBubble>
        </WhatsappChat>
      </Pattern>
      <Pattern title="Conversación de WhatsApp">
        <MessageGroup>
          <ChatMessage
            outgoing={false}
            sender={null}
            avatar="patient"
            place={{ first: true, last: false, patientInitials: "LG" }}
            footer="17:41"
          >
            ¿Puedo pasar el turno al viernes?
          </ChatMessage>
          <ChatMessage
            outgoing={false}
            sender={null}
            avatar="patient"
            place={{ first: false, last: true, patientInitials: "LG" }}
            footer="17:42"
          >
            Foto
            <div className="mt-2">
              <Button variant="outline" size="sm">
                Ver foto
              </Button>
            </div>
          </ChatMessage>
        </MessageGroup>
        <MessageGroup>
          <ChatMessage
            outgoing
            sender="Rita Prueba"
            avatar="member"
            place={{ first: true, last: false, patientInitials: null }}
            footer={
              <>
                17:43
                <WhatsappStatus status="read" />
              </>
            }
          >
            Sí, te lo pasamos al viernes 13 a las 10:30.
          </ChatMessage>
          <ChatMessage
            outgoing
            sender="Rita Prueba"
            avatar="member"
            place={{ first: false, last: true, patientInitials: null }}
            pending
            footer={
              <>
                17:50
                <WhatsappStatus status="waiting" />
              </>
            }
            under={
              <p className="text-muted-foreground text-xs">Se envía cuando el paciente responda.</p>
            }
          >
            Te esperamos.
          </ChatMessage>
        </MessageGroup>
      </Pattern>
    </div>
  );
}
