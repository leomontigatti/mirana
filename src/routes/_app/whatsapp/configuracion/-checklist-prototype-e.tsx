import { Link } from "@tanstack/react-router";
import { Fragment } from "react";

import { RecordSection } from "#/components/record-section.tsx";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "#/components/ui/item.tsx";

import {
  NewBadge,
  order,
  statusIcons,
} from "#/routes/_app/whatsapp/configuracion/-checklist-prototype.tsx";
import type { Stubs } from "#/routes/_app/whatsapp/configuracion/-checklist-prototype.tsx";
import { dItem } from "#/routes/_app/whatsapp/configuracion/-checklist-prototype-d.tsx";
import type { DItem } from "#/routes/_app/whatsapp/configuracion/-checklist-prototype-d.tsx";

// PROTOTYPE (#598), never merged: variant E, on shadcn's `item`. What is not
// met comes first, each an outlined item that says what happens meanwhile and
// links where to fix it; what works follows as compact lines, title only. The
// page keeps its own `Número` and `Contactos de derivación` cards.

/** `Ver prestaciones, personal y horarios.`: only the page names link. */
function SeeLinks({ links }: { links: DItem["links"] }) {
  if (!links.length) {
    return null;
  }
  return (
    <>
      {" Ver "}
      {links.map((link, index) => (
        // A fragment, not a span: the description styles only its own links (`[&>a]`).
        <Fragment key={link.label}>
          {index > 0 && (index === links.length - 1 ? " y " : ", ")}
          <Link to={link.to}>{link.label}</Link>
        </Fragment>
      ))}
      .
    </>
  );
}

export function VariantE({ stubs }: { stubs: Stubs }) {
  const items = order.map((id) => ({ id, ...dItem(stubs, id) }));
  const pending = items.filter((item) => item.status !== "ok");
  const working = items.filter((item) => item.status === "ok");
  return (
    <RecordSection title="Estado del asistente" action={<NewBadge />}>
      <div className="flex flex-col gap-6">
        {pending.length > 0 && (
          <ItemGroup>
            {pending.map((item) => (
              <Item key={item.id} variant="outline" role="listitem">
                <ItemMedia variant="icon">{statusIcons[item.status]}</ItemMedia>
                <ItemContent>
                  <ItemTitle>{item.title}</ItemTitle>
                  <ItemDescription>
                    {item.description}
                    <SeeLinks links={item.links} />
                  </ItemDescription>
                </ItemContent>
              </Item>
            ))}
          </ItemGroup>
        )}
        {working.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground text-sm">
              {pending.length
                ? "Ya funciona"
                : "El asistente puede responder, dar turnos y derivar."}
            </p>
            <ItemGroup>
              {working.map((item) => (
                <Item key={item.id} size="xs" role="listitem">
                  <ItemMedia variant="icon">{statusIcons.ok}</ItemMedia>
                  <ItemContent>
                    <ItemTitle>{item.title}</ItemTitle>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </div>
        )}
      </div>
    </RecordSection>
  );
}
