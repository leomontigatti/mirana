import { createFileRoute, Link } from "@tanstack/react-router";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import { RefusalMessage, useFormAction } from "#/components/admin-form.tsx";
import { DataTable, RowName, useClientDataTable } from "#/components/data-table.tsx";
import type { DataTableColumn } from "#/components/data-table.tsx";
import { CreateButton } from "#/components/form-page.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { Badge } from "#/components/shadcn/badge.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import { Spinner } from "#/components/shadcn/spinner.tsx";
import { getWhatsappSettings, refreshWhatsappTemplates } from "#/server/whatsapp.functions.ts";

import {
  eventLabels,
  templateCategoryLabels,
  templateRefusalMessages,
  templateStatusLabels,
  templateStatusVariants,
  timingLabel,
  unsentLabel,
  unsentToAccountLabel,
} from "#/lib/whatsapp-template-copy.ts";
import { isEventTemplate } from "#/lib/whatsapp-templates.ts";

export const Route = createFileRoute("/_app/whatsapp/plantillas/")({
  head: () => ({ meta: [{ title: "Plantillas · mirana" }] }),
  loader: () => getWhatsappSettings(),
  component: Templates,
});

type Settings = Extract<Awaited<ReturnType<typeof getWhatsappSettings>>, { ok: true }>;

type ListedTemplate = Settings["templates"][number];

/** A template, with its latest version on the number's account, if it was ever submitted there. */
interface TemplateRow {
  id: string;
  name: string;
  /** When it goes, or for an event template its event. */
  when: string;
  latest: ListedTemplate["versions"][number] | undefined;
  /** Whether it was submitted to another account only (#618). */
  otherAccountOnly: boolean;
}

function rowOf(template: ListedTemplate): TemplateRow {
  const when = isEventTemplate(template.id)
    ? eventLabels[template.id]
    : template.timing
      ? timingLabel(template.timing)
      : "";
  const latest = template.versions.find((version) => !version.otherAccount);
  return {
    id: template.id,
    name: template.name,
    when,
    latest,
    otherAccountOnly: !latest && template.versions.length > 0,
  };
}

const columns: DataTableColumn<TemplateRow>[] = [
  {
    id: "name",
    header: "Plantilla",
    cell: (row) => (
      <RowName
        name={row.name}
        link={{ to: "/whatsapp/plantillas/$templateId", params: { templateId: row.id } }}
        status={<TemplateStates row={row} />}
        detail={row.when}
      />
    ),
  },
];

/** A template's state in Meta, and a category Meta changed, beside its name. */
function TemplateStates({ row: { latest, otherAccountOnly } }: { row: TemplateRow }) {
  if (otherAccountOnly) {
    return <Badge variant="warning">{unsentToAccountLabel}</Badge>;
  }
  if (!latest) {
    return <Badge variant="secondary">{unsentLabel}</Badge>;
  }
  return (
    <>
      <Badge variant={templateStatusVariants[latest.status]}>
        {templateStatusLabels[latest.status]}
      </Badge>
      {latest.category !== "utility" && (
        <Badge variant="warning">{templateCategoryLabels[latest.category]}</Badge>
      )}
    </>
  );
}

function Templates() {
  const settings = Route.useLoaderData();
  if (!settings.ok) {
    return <RefusalMessage message={templateRefusalMessages[settings.reason]} />;
  }
  return <TemplateList settings={settings} />;
}

/** The organization's templates, its own and the event templates, and each one's latest verdict at Meta. */
function TemplateList({ settings }: { settings: Settings }) {
  const action = useFormAction(templateRefusalMessages);
  const [unread, setUnread] = useState<string | null>(null);
  const { table, pager } = useClientDataTable({
    rows: settings.templates.map(rowOf),
    columns,
    getRowId: (row) => row.id,
  });

  async function refresh() {
    setUnread(null);
    await action.run(async () => {
      const result = await refreshWhatsappTemplates();
      const [failure] = result.ok ? result.failures : [];
      if (failure) {
        setUnread(failure.message);
      }
      return result.ok ? { ok: true } : result;
    });
  }

  const missing = settings.templateMissing && templateRefusalMessages[settings.templateMissing];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={Boolean(missing) || action.pending}
              onClick={() => void refresh()}
            >
              {action.pending ? (
                <Spinner data-icon="inline-start" aria-hidden />
              ) : (
                <RefreshCwIcon data-icon="inline-start" aria-hidden />
              )}
              Actualizar estados
            </Button>
            <CreateButton link={<Link to="/whatsapp/plantillas/nueva" />}>
              Nueva plantilla
            </CreateButton>
          </div>
        }
      />
      {missing && (
        <Alert variant="warning">
          <AlertTitle>No se pueden enviar plantillas a Meta</AlertTitle>
          <AlertDescription>{missing}</AlertDescription>
        </Alert>
      )}
      {action.error && (
        <Alert variant="destructive">
          <AlertTitle>No se pudieron actualizar los estados</AlertTitle>
          <AlertDescription>{action.error}</AlertDescription>
        </Alert>
      )}
      {unread && (
        <Alert variant="warning">
          <AlertTitle>Meta no devolvió el estado de alguna plantilla</AlertTitle>
          <AlertDescription>{unread}</AlertDescription>
        </Alert>
      )}
      {/* The event templates are always there: never empty. */}
      <DataTable table={table} pager={pager} empty={null} />
    </div>
  );
}
