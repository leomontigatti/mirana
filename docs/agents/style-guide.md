# Style guide

The judgement calls of the interface, written with the first screens, one decision at a time,
each with the reason and a component that gets it right.

The mechanical rules live in `pnpm lint`, each message carrying its reason: `@shadcn/lint`'s
rules and the repo's `ui` plugin (`scripts/oxlint-ui-plugin.mjs`), configured in
`vite.config.ts` and tested in `tests/lint/ui-rules.test.ts`. Where they disagree with this
page, they are current. Why a linter and not only this page:
[design-system-enforcement.md](../research/design-system-enforcement.md).

`/dev/patrones`, served only by `pnpm dev`, draws each pattern once. A pattern added here gets an
entry there in the same PR.

What is settled already:

- The base is shadcn/ui on Tailwind 4, in the `base-nova` style, on Base UI (see [shadcn.md](./shadcn.md)).
- **The palette is neutral greys with a near-black `primary`** (`src/styles.css`). Colour carries a
  meaning and nothing else: focus is a grey ring (`ring`), and the semantic tokens (`destructive`,
  `warning`, `info`, `success`) are states. A state's token fills a dot, and its look on a tint
  is one per state, shared by `Badge`, `Alert` and the toast (`alertTones`, Alerts): a screen
  never draws a state's tint or its `-foreground` text itself (`ui/state-colours`). shadcn's own components keep their `text-destructive`: a menu's `Archivar`, a field's
  error, a `destructive` button, and an error line of ours beside a form. A brand colour, if one comes, is never one of them.
- **The type is Inter on Tailwind's scale, with `text-sm` at 13px** on a 20px line (`src/styles.css`). Rows stay 40px. Numbers are
  proportional, the font's own.
- **Icons are `lucide` at a stroke of 1.5**, set once for every icon in `src/styles.css`, and sized by
  the component that holds them (`size-4`): an icon never sets its own `strokeWidth` (`ui/no-icon-stroke`).
- **Whatever a click acts on shows the pointer**: a link, a button, a tab, a checkbox, a select or
  combobox trigger, and a menu item or an option, by one rule in `src/styles.css`; a disabled
  one keeps the arrow, and a text box its caret.
  A screen never sets `cursor-pointer` or `cursor-default` (`ui/no-cursor-class`).
- The UI is Spanish; the copy is written with the user's terms from `GLOSSARY.md`
  (the `ui:` values), not with code identifiers.
- **Tokens and variants before classes.** A colour, radius or state comes from a token or a
  component variant, and `className` is for layout. A component in `src/components/ui` keeps
  its look: pick a `variant` or `size`, never restyle it from a screen. A case with no token
  gets a one-off class; a second case gets a variant or a component. A new token, variant or
  typeface is a product decision: ask before adding one.
- **A badge only shows a state out of the ordinary**: an archived record (`ArchivedBadge`), an
  incomplete patient, a minor, a patient without WhatsApp. The regular state has none: no `Activo`
  badge, no `Estado` filter, since a list already shows only active records. A state is a `Badge`
  beside the name, never ` · Archivado` in the text, and a table has no `Estado` column. Every list looks alike unless a screen says otherwise: its first cell is
  `RowName` (`data-table.tsx`), the only way a list links a row: its name or link and its states
  beside the name. An avatar with up to two initials (`avatar`) and a `detail` line under the name
  (a template's timing) are each a deliberate choice, off by default. A badge's colour means what an
  alert's and a toast's does, and looks the same: the `warning` badge is the `warning` alert's
  border, tint and text: `warning` and `destructive` for what changes what someone does
  next, and neutral for the rest. On the calendar, colour says
  which practitioner, so a status there is an icon.

  | State                                         | Variant       |
  | --------------------------------------------- | ------------- |
  | `Cancelado`, `Atendido`                       | `secondary`   |
  | `Archivado`, `Archivada`, as its page's alert | `info`        |
  | `Sin WhatsApp`, as its page's alert           | `info`        |
  | `Sobreturno`, `Menor de edad`                 | `outline`     |
  | `Incompleto`                                  | `warning`     |
  | `Ausente`, `Turnos a reprogramar` count       | `destructive` |

- **A record is archived, never deactivated**: `Archivar` takes it out of use and `Restaurar`
  brings it back; its badge says `Archivado` or `Archivada`, and a message about it `está
  archivado` (GLOSSARY.md, `inactive`). A list shows only active records; its `Archivados` (or
  `Archivadas`) filter, off by default, adds the archived ones (`archivedFilter`,
  `src/components/filter-groups.ts`). An archived record's page says so in an `info` alert
  above the form (`Paciente archivado`, `ArchivedAlert`), with `Restaurar` as its action for whoever may restore
  it, its action (Alerts), and what someone else can do instead
  for the rest. Every record page has it, through `activeRecord`'s `archived` (its title and what
  archiving it changes); a form dialog's record shows `Restaurar` in its footer instead.

- **An existing component before new markup.** Look in `src/components/ui` and the shared
  components in `src/components/` ([codebase-map.md](./codebase-map.md#layout)) before writing
  one; extend one with a variant rather than copy its markup. A shadcn component the screen
  needs is added with the CLI ([shadcn.md](./shadcn.md)), never written by hand.
- **Stop and ask when the guide has no answer.** A screen that needs a component, a pattern or
  a layout this page and the shared components do not cover is a design decision, not an
  implementation detail: stop and ask the user before building it, with what you would do and
  why. Once decided, it goes in the same PR as a component, a lint rule where a machine can judge
  it, and a line here, so the next screen finds it.

## Copy

A screen is used, not read: its words are the ones a person needs to act. What an agent tends to
add beyond them reads as generated and buries the rest.

- **A line under a heading says what the heading does not.** A dialog's `description` says what
  Form dialogs give it to say, never the title again or an order to manage it. A page has no
  subtitle (Page shell). A section, a card or a menu item gets no line of its own unless it
  carries a fact.
- **No text narrates the screen or how it was built**: no `Hacé clic en el botón para empezar`,
  `Esta tabla muestra los turnos`, `(se actualiza en tiempo real)`. An instruction earns its place
  only where the user would otherwise get it wrong: a field's rule (`Código de área sin 0 y
  número sin 15.`), an empty state's way to start.
- **Only the label names a field.** A placeholder shows an example of the
  format (`Av. Colón 1234, Córdoba`) and a hint states a rule (Forms); neither repeats the label.
- **Say what happens, not how it feels.** Name the mechanism, the person or the number:
  `underthing deja de enviar y recibir mensajes de WhatsApp hasta que conectes un número de
  nuevo.`, never `Desconectá tu WhatsApp fácilmente.` No adverb that a number or a stronger verb
  could replace (`fácilmente`, `rápidamente`, `simplemente`), and no sentence that would fit
  another product unchanged.
- **Name who acts when it changes what the user expects**: underthing, the patient, the
  practitioner or `vos`. `No le llega al paciente.` says who does not get the message; a bare
  `se envía` leaves the reader asking who sends it. An impersonal `se` stays where the actor does
  not matter (`Todavía no se envió a Meta`).
- **No em dash in a sentence**: a period or a comma instead. A lone `—` stands for an empty value
  (`Detail`, `src/components/record-section.tsx`).

## Page shell

Every signed-in screen sits in one shell, `_app.tsx`, for every role: the sidebar, and the page
beside it, as a rounded panel inset on the sidebar's background (`Sidebar`'s `variant="inset"`).

- **Every role opens on the calendar**: `/` goes to `/agenda`.
- **A new screen gets one link in the sidebar**, in `src/components/app-nav.ts`, in the group that
  fits: `Día a día` for what reception uses all day, `Profesionales` for what a practitioner sets
  up, `Administración` for the organization's own setup. A detail page gets no link: its parent
  stays current. A new group is a product decision: ask.
- **An area of several pages is a folder in its group**: a link with a chevron that opens its
  entries (`SidebarMenuSub`, in a `Collapsible`), never a page of its own, and open while the
  current page is one of them: `WhatsApp`, with `Configuración` and `Plantillas`. Its entries have
  no icon: with the sidebar collapsed, the folder's icon stands for them, and a click on it opens
  the menu.
- **A link is hidden only when the screen has nothing for that role.** The menu spares a click and
  guards nothing: the screen's server functions decide what a member may do.
- **Every link has a `lucide` icon**, the only thing left when the sidebar is collapsed.
- **The sidebar is shadcn's stock one**: links in the sidebar's foreground at regular weight,
  filled grey on hover; the current page keeps that grey fill (`sidebar-accent`), in semibold
  for a link and medium for a folder's entry, and moves at once when the page changes. Opening a
  folder, or clicking one on the collapsed menu, jumps the menu to its entries (no smooth
  scroll: LEO-74), and the menu fades at an edge past which links are
  hidden. A count beside a
  link, `A reprogramar`'s, is a `destructive` `Badge` in `SidebarMenuBadge`.
- **A navigation that waits shows a thin bar across the top** (`NavigationProgress`), only once it
  has waited 160ms, so a quick one shows nothing. A page has no skeleton and no spinner of its own.
- **A page has no title or subtitle**: the top bar's breadcrumbs name it, and a page never adds
  its own `<h1>` (`pnpm lint` enforces it). `PageHeader` takes what a page shows of itself:
  `actions`, the buttons that act on the whole page, at the end of the top bar, each with an icon of
  its own, no two alike on a page, since a phone shows the icon alone; and `status`, its
  record's `Badge`, right after the breadcrumbs, wrapping onto a second line on a narrow phone. A state of the
  record to know about, such as why a conversation was handed off, is an alert (Alerts).
  A page that is one card holding one form,
  `/ingresar` and `/cambiar-contrasena`, is titled by its `CardTitle`.
- **A refused detail page keeps its breadcrumbs**, above the refusal's `ErrorAlert`, with the
  way back to its list: `/conversaciones/$conversationId`.
- **The top bar holds the breadcrumbs and the member's own things.** After the sidebar's toggle,
  `AppBreadcrumbs` names the section as the sidebar does, then the steps a page under it declares
  in its route's `staticData.crumbs` (`fixedCrumbs` for fixed labels, a `Crumbs` component with
  `PageCrumbs` when a step names a record), then the page's `status` and, at its end, its
  `actions`.
- **The sidebar's header is the organization**, a `primary` avatar with a `HouseHeartIcon` and its
  name, with a red dot while notifications are unread. It opens the account menu (`UserMenu`):
  the member's avatar, name and email, `Notificaciones` with the unread count, `Cambiar
  contraseña`, and past a separator `Cerrar sesión` in red.

## Filters

- **What narrows a list or the calendar is `FilterBar`** (`src/components/filter-bar.tsx`), never
  a row of selects. A form that asks and answers, such as `/disponibilidad`, stays a form.
- **Every filter with values is a button of its own, always shown**: a plus and its name while off; once
  applied, its icon, its name, a divider and the value as a `secondary` badge. Its popover lists
  the values, the picked one checked, and ends with `Limpiar filtro`. There is no button that
  clears every filter at once. A filter that always holds a value, the calendar's `Consultorio`,
  is `required`: it has no `Limpiar filtro`.
- **A filter's icon is the one the sidebar gives its concept.** Its list gets a search box past
  seven values.

## Edges

The edges are shadcn's own, as its components write them (`ui/edge-tokens` rejects `shadow-2xs`, a
shadow past `shadow-lg`, an arbitrary shadow other than the sidebar `outline` button's stock edge,
`shadow-[0_0_0_1px_var(--sidebar-border)]` and its hover's `--sidebar-accent`, and a `ring-foreground` other than `/10`):

| Edge                                    | For                                                           |
| --------------------------------------- | ------------------------------------------------------------- |
| `border-input`                          | A field: an input, a select, a textarea                       |
| `border-border`                         | An `outline` button                                           |
| `ring-1 ring-foreground/10`             | A card, a list's frame, a dialog                              |
| `shadow-md` or `shadow-lg` and the ring | What floats over the page: a menu, a popover, a select's list |

- **A group of controls shares its parts' borders** (`ButtonGroup`), with no gap between them:
  the phone field's country and number read as one field.
- **A toast** keeps its `border` and `shadow-lg`.
- **The page itself rests on the sidebar's grey**: the inset panel the shell draws takes stock
  `shadow-sm` and no border.

## Motion

Motion says where something came from and that something changed; it never decorates. Every
duration is a step of shadcn's scale, on Tailwind's easings and `tw-animate-css`'s enter and exit
(`ui/motion-tokens`), except a toast's, which keeps the swipe and stack motion shadcn ships with it:

| Duration | For                                                               |
| -------- | ----------------------------------------------------------------- |
| 100ms    | What opens: a menu, a select, a popover, a dialog                 |
| 150ms    | A hover, a press, a focus, a sheet's overlay (Tailwind's default) |
| 200ms    | What slides: a sheet, the sidebar                                 |

- **What opens zooms in from what opened it and fades**; what closes fades. A folder opens at once.
  Nothing else moves: rows, counts
  and a record's name between pages stay still.
- **Under the system's reduced-motion setting, nothing moves**: every animation and transition
  ends at once.

## Empty states

- **A page or a list with nothing to show is `EmptyState`** (`src/components/empty-state.tsx`;
  `pnpm lint` rejects the ui `Empty` anywhere else, `ui/no-raw-empty`), with the icon the sidebar
  gives its concept, in a dashed outline centred in the space the page leaves. Inside a form, a
  dialog, a menu or a section of a page, a sentence is enough.
- **Its title is short, `Sin consultorios`; its description says there are none yet, then how to
  start**: `Todavía no hay consultorios. Empezá creando el primero.` Without the permission to
  start, the first sentence stands alone.
- **What to do next is a button in it**, as shadcn's `Empty` shows: `CreateButton` for a create,
  `EmptyStateLink` for a way elsewhere, the main action first and the rest `outline`, even when the
  page header has the same button. Pass only the buttons the viewer may use.
- **A list with no records has no search, filters or footer** (`DataTable`'s `noRecords`): the
  empty state's buttons are all there is to do. A search that finds nothing keeps them, and says
  so with `NoMatches`.
- **A list that hides archived records says none exist only when that is true.** Its loader
  answers `onlyInactive` when the default list is empty because every record is archived; then
  the empty state says `No hay consultorios activos` and offers `Ver archivados`. `/dev/patrones`
  shows each case.

## Tables

- **A list of records is `DataTable`** (`src/components/data-table.tsx`): `useClientDataTable` when
  the loader sends the whole list, `useServerDataTable` when a list can grow without limit, so the
  server searches and pages it. The `ui/no-raw-table` lint rule rejects any other table.
- **Rows are 40 px, with no actions column.** The cell that names the record holds its `RowLink`,
  and only that link opens it, so the rest of a row can be selected and copied. Every action lives
  on the record.
- **One toolbar, above the table:** `SearchInput`, then `FilterBar`. A list's show-or-hide choices
  are filters, not buttons in the header.
- **A server search waits 300 ms for typing to pause**, shows a spinner in the box, and shows only
  the answer to the text in the box: earlier rows never stand in for it.
- **The footer counts:** `25 de 36 registros`, on the left, with the pager on the right when there
  is more than one page. A patient search has no count: it stops at its 20 best matches, and when
  more patients match, a muted line under the results says so and asks for more text.
- **A list page takes the full width.** Search text stays out of the URL, the patients' and the
  inbox's alike.
- **A short fixed list has no search or filters**, only the table and its count: `DataTable`
  with no `search`, as `/whatsapp/plantillas`, whose set of templates never changes.

## Form pages

- **By default, a create or an edit is a page of its own**, `FormPage`
  (`src/components/form-page.tsx`), never in a list, a card or a side panel. The exceptions are
  [Form dialogs](#form-dialogs), each named there. `pnpm lint` rejects any other `<form>`
  (`ui/no-raw-form`). `CreateButton` opens a create, with a leading plus: in the `PageHeader`'s
  `actions`, at the end of the top bar, and again in the list's `EmptyState`.
- **A form that holds a form of its own goes in `lead`**, above the form element: booking's patient
  picker, whose quick registration submits apart. Its problems still show under its field.
- **A create's submit button names the thing**: `Crear prestación`, `Agregar cobertura`, never
  a bare `Crear`.
- **A form is one `Card`** (`FormPage` draws it): the fields in rows by their size in its
  content ([Forms](#forms)), and the actions in its footer, which sticks to the bottom of the window
  so a long form never hides them. The actions sit in one row: `Volver` on the left,
  `Descartar cambios` and the submit button on the right. The right-hand buttons wrap under
  `Volver` only when they do not fit, as the three and a long label (`Guardar y enviar a Meta`) at
  390px.
- **`Volver` goes where the browser's back goes**, so a list comes back with its filters and page.
- **On an edit, `Descartar cambios` shows once something differs from what the form opened with.**
  A create has none (`FormPage`'s `creates`): with no saved values to go back to, it would only
  empty the form, which `Volver` already does.
- **While saving, the submit button is disabled and shows a spinner, and the other buttons are
  disabled with it.** The spinner is the visible reason a disabled button needs. With nothing
  changed, the submit button stays enabled: nothing would say why it is not.
- **Leaving with unsaved changes asks**, by any way out: `Volver`, the sidebar, the browser's back,
  a closed tab, on a create as on an edit. `Descartar cambios` asks the same question, because it
  cannot be undone.
- **A successful save goes back**, unless what comes next is on the new record: a registered patient
  opens their page. A save the page must confirm stays: the starting password's `Listo`.
- **A record has one form for its own fields**: its page shows values in `RecordSection`s
  (`src/components/record-section.tsx`), and one `Editar` opens them all, saved together in one
  transaction, until the record's page becomes its form (below). A record of its own, such as a
  coverage, keeps its own page unless it is a form dialog's; a one-off action, such as a starting
  password, opens a dialog.
- **A page of settings is `RecordSection`s**, one per setting, each showing its values; its
  `Editar` opens that setting's own form page, saved apart from the rest, and a section that
  leads elsewhere has that link as its action (`Probar`): `/whatsapp/configuracion`.
- **A record's page is its edit form**, the model being an insurer's
  (`/obras-sociales/$insurerId`); detail pages move to it one by one. The list's name opens it: no detail page, no `Editar`. Its fields are
  the create's, in the same order, so a create and an edit look alike.
- **The breadcrumbs name the record, with its state badge after them** when there is one
  (`ArchivedBadge`, which shows none on an active record),
  and its actions at the end of the top bar in one `Acciones` menu (`activeRecord`'s `menu`,
  `src/components/admin-form.tsx`): a create for each of its lists first, such as `Agregar
  cobertura`, then, past a separator, `Archivar` in red or `Restaurar`, or `Eliminar`. Its
  items each lead with a `lucide` icon: `PlusIcon` for a create, `ArchiveIcon` and
  `ArchiveRestoreIcon`, `Trash2Icon` for `Eliminar` or `Quitar`. One
  that asks first keeps asking: its dialog sits outside the menu (`useDeactivation`). The browser tab
  names the page as its breadcrumbs do: the record's name on its page (`pageHead`, `src/lib/page-title.ts`).
- **A record with lists of its own gets full-width `Tabs` under the top bar**: `Datos generales`
  first, holding the form, then one tab per list, named by it with a count of its active rows in an
  `outline` `Badge` (the tab list's background hides a `secondary` one). A list in a tab has no
  heading or button of its own: its create is in `Acciones`, and again in its empty state. A
  patient's page splits its form over `Datos generales` and `Contacto` (one form; a refusal opens
  the tab of the field it names), shows `Cobertura` (the one the patient has, or `Particular`)
  and `Responsables` only once there is one,
  and ends with `Actividad`: `Turnos`, the past ones collapsed, and for an admin `Historial`,
  collapsed, each a line of shadcn's `Trace` that opens on its detail. A
  list page of its own keeps its create button visible in the top bar (`Nuevo consultorio`).
  The form's tab stays mounted, so an edit survives a look at another tab, and a tab switch is no
  navigation, which would ask before discarding it. `?seccion=` only picks the tab a page
  opens on; a list row's pages lead back to their tab with it. A list in a tab is a `DataTable`
  like any other, and a row's actions, such as a coverage's `Quitar`, are
  in its own page's `Acciones`, never buttons in the row.
- **Who can't edit the record sees its badge and its lists**, with no form and no tabs. Its
  list's name cell links only for someone who may open the page, and is plain text otherwise.
- **The office has no page of its own**: its form page, `Datos de la sede`
  (`/consultorios/sede`), opens from its rooms' list, whose top bar has an `Acciones` menu with
  that one item beside `Nuevo consultorio`; its save goes back to the list. It is the one list
  page with an `Acciones` menu, and the one whose item opens another record's form page
  (the winner comment on LEO-6 of 2026-11-26).
- **A page that is only its form stays as it is**: `/ingresar`, `/cambiar-contrasena`, and
  `/disponibilidad`, which asks and answers.

## Form dialogs

The exception to a page of its own: a create and an edit in a `FormDialog`
(`src/components/form-dialog.tsx`) over the list the record lives in. Only the records listed
here take one; a new one is a product decision, added to this list first.

- **A record qualifies when it is small and lives only in its parent's list**: a few short fields,
  no list of its own, no history worth a page, nothing that links to it. Anything bigger stays a page:
  a dialog cannot hold tabs, a long form, or a list, and a page can be linked and gone back to.
- **Today: the rooms** (`/consultorios`), created from the header's `Nuevo consultorio` and
  edited from the room's name.
- **The list opens it**: the row's name is a button (`RowName`'s `onOpen`) that looks like the
  other lists' links, and `CreateButton`'s `onClick` opens an empty one. No URL changes.
- **Its title is the record's name with its state badge**, like a record's page, and a create's
  is the thing (`Nuevo consultorio`). The description says what it holds.
- **The fields stack in one column**, in the create's order, as on the page they replace.
- **The footer holds every action**: the record's state action (`Archivar` in red or
  `Restaurar`) on the left; `Cancelar` and the submit, named as on a page, on the right. No
  `Acciones` menu: there is room for the one action a small record has.
- **A question asked from it replaces its content**, never a second dialog over it
  (`FormDialog`'s `question`): `Cancelar` goes back to the form as it was left.
- **Closing drops what it holds**, by `Cancelar`, Escape or the close button, with no question
  first: it holds a few fields, and nothing else is lost. A click outside does not close it.
- **A save or a state change closes it**, and the list reloads behind it. A refusal shows above
  the fields, or under the field it names, with focus on the first problem, as on a page.

## Forms

What a form checks and when, after GOV.UK's
[validation pattern](https://design-system.service.gov.uk/patterns/validation/) and the rules
carried over from en-escena.

- **A form's values live in `useAppForm`** (`src/components/app-form.tsx`, on TanStack Form): each
  field is a `form.AppField` with one of its field components, and a form needing a new kind adds
  one there. `pnpm lint` rejects an uncontrolled input (`ui/no-uncontrolled-input`). The pages
  that are only their form (`/ingresar`, `/cambiar-contrasena`, `/disponibilidad`) are the
  exception: they read the form's `FormData` on submit and show one problem in an `ErrorAlert`,
  with no per-field errors or unsaved changes for the form kit to hold. Their inputs stay
  uncontrolled, so what the browser autofills or a user types before hydration is what submits,
  save `/disponibilidad`'s `Fecha`: a controlled `DateInput` that submits through a hidden input,
  so a date typed before the page hydrates is not what submits: the date the page opened with,
  today's unless the address names one, is.
- **A field is `Field` with a `FieldLabel`, never a hand-made wrapper** (`pnpm lint` enforces it:
  `ui/no-bare-label`). The label sits above the input. A placeholder shows an example, never the
  label.
- **A value the form shows but cannot change is a read-only field**, `TextField`'s `readOnly`,
  never a disabled input or plain text: it keeps the field's place and label, on the sidebar's
  background (`bg-sidebar`), its label and value muted, with a small lock (`size-3`) at its end;
  a read-only select (`SelectField`'s `readOnly`) or combobox shows the lock in place of its
  chevron (local edits in `src/components/ui/field.tsx`, `input-group.tsx`, `select.tsx` and
  `combobox.tsx`; `/dev/patrones`, `Campos de solo lectura`). The lock says only that
  it is locked; why, and what unlocks it, is an `Alert` above the form (Alerts), never the
  field's hint.
- **A rule the user needs while typing is a hint under the field**: a `FieldDescription`, with
  the input's `aria-describedby` pointing at it: `PhoneField` (`src/components/phone-field.tsx`).
- **A person's phone is the form kit's `PhoneField`**, never a text field: a select of two
  options, `🇦🇷 +54` (the default) and `Otro`, joined to the number. With `🇦🇷 +54` the number is
  10 digits, the area code without its `0` and the number without its `15`, with the placeholder
  `3515551234` and the hint `Código de área sin 0 y número sin 15.`; with `Otro` it is the whole
  international number, checked only as E.164 (a `+` and 8 to 15 digits). The number takes only
  the characters its option allows, digits and `Otro`'s leading `+`. In this project `Otro` has
  the hint `Con el código de país, como en WhatsApp: +59899123456.`, since every phone is reached
  by WhatsApp. Only the hint and the refusal of a wrong Argentine number name the `0` and the
  `15`; everywhere else a phone shows as stored, in E.164 with no spaces (`+5493515551234`). Picking an option
  moves the focus to the number, and a refused number marks the option's button too. The form holds the country and the number apart, and `phoneSchema`
  (`src/lib/patients.ts`) reads them into E.164. Every phone a person is reached at takes it: a
  patient's, a guardian's and the organization's `Teléfono para urgencias`; only a search box
  reads a phone typed as text. In a patient's `Contacto` it is a `half` on a row of its own, with
  `Ver conversación` after the number once their number has a conversation the reader may open.
- **A form's fields sit in rows of up to twelve columns, by the form's own width** (`FormGrid`,
  `src/components/app-form.tsx`, which `FormPage` holds its fields in, a container query rather
  than the window's breakpoints): one column below 448px, as on a phone; six from 448px, where a
  quarter or a third takes half the row and a half the whole row; twelve from 900px, where a
  quarter holds a date and time (213px). Every field of the form kit takes a `size`: `quarter`
  (three columns; four to a row at twelve), `third` (four; three to a row at twelve), `half`
  (six; two to a row at twelve) or `full` (the row). A field is a `quarter` unless what it holds
  needs more, judged by its content and the form's layout, not by its kind. A row's fields share
  its width evenly when the row is a subject of its own: two to a row are `half`, three `third`,
  as a patient's (below). Otherwise:
  - `full`: a text area, a group of checkboxes, the patient search, the free times, a block such
    as a template's text beside its preview (the form kit's text area, checkbox group and both
    comboboxes default to it);
  - `half`: an email, an address, a medical service, a template's name, a specialty, and a select
    whose longest option does not fit a quarter, measured in the browser at 1440 px;
  - `quarter`: the rest, names, a phone, a document's type and number, dates, times, durations,
    a checkbox whose label fits.
- **Related fields share a row; a field that starts a new subject starts a new row**
  (`startsRow`). A patient's: `Nombre` · `Apellido`, then `Apodo` · `Fecha de
  nacimiento`, then `Tipo de documento` · `Número de documento`, then `Correo electrónico` ·
  `Domicilio` (in `Contacto`), then `Teléfono` alone; a quick registration has only `Nombre` · `Apellido` · `Teléfono`. A
  child that is no field (a section, an alert, a line of text) takes the whole row; a section is a
  `FormGrid` of its own, inside the form's: `/dev/patrones`, `Campos por tamaño`. What a missing
  field means for the record is an `Alert` above the form, not a section's description: a
  patient with no birth date (`IncompleteAlert`).
- **An option that needs a mark, such as a colour's swatch, is a `MarkedSelectField`**, which
  shows the mark beside each option and inside the box; any other choice from a list is a
  `SelectField`, shadcn's `Select` (`OptionSelect`, `src/components/option-select.tsx`), its
  options as data, its list opening below the box (never over it, aligned on the picked option).
  A native select is not used: `pnpm lint` rejects a raw `<select>`, and shadcn's `Select`
  outside `OptionSelect` (`ui/use-option-select`), where it would open over the box.
- **A checkbox is a horizontal `Field` with `className="w-fit"`**, the box before its label:
  without `w-fit` the label fills the row, and a click on the empty space ticks the box.
  A group of them is a `FieldSet` with a `FieldLegend variant="label"`, and its boxes in a
  `FieldGroup data-slot="checkbox-group"`.
- **A date is a `DateField` and a time a `TimeField`**, two fields side by side, never
  `type="date"`, `type="time"` or `datetime-local`: the browser draws those in its own language
  and clock. They are typed as `dd/mm/aaaa` and `HH:mm` (`src/components/date-time-input.tsx`).
  A date or a time shown to a person is written by `src/lib/dates.ts`: day first, on a
  24-hour clock, with Spanish names, in the zone the caller passes, never the process's
  or the browser's. `pnpm lint` keeps
  hand-written formats out (`ui/no-raw-date-format`).
- **An optional field says so; a required one is unmarked.** Every form-kit field a user may leave
  empty takes `optional`, which puts an `info` `Opcional` badge at the end of its label (`FormFieldLabel`,
  `src/components/form-fields.tsx`), never `(opcional)` typed into the label and never an
  asterisk on a required one. A required field keeps `required` on its input.
- **A password is a `PasswordField`** (`PasswordInput` on a page that reads its `FormData`,
  `src/components/password-input.tsx`): hidden as typed, with an eye at its end that shows it,
  and no strength meter. A password takes only what a keyboard types without accents
  (`hasPlainCharacters`, `src/lib/password-change.ts`): no space, accented letter, `ñ` or emoji,
  refused with `Usá solo letras sin tilde ni eñe, números y signos, sin espacios.`
- **Every `<form>` takes `method="post"`.** Submitted before the page hydrates, the browser sends
  the form on its own, and a GET puts every field, a password included, in the URL, the history and
  any access log. `pnpm lint` enforces it (`ui/require-post-method`).
- **Every `<form>` takes `noValidate`.** The browser's own `required` and `type="email"` popups
  speak the browser's language and style, and run before the form's own check. `required` stays
  on the input for what it tells a screen reader. `pnpm lint` enforces it
  (`ui/require-no-validate`).
- **Validate on submit, never as a field loses focus or while typing.** A check on blur
  interrupts someone still filling the form in, and catches people who type slowly the most. The
  form's Zod schema is the check, with `safeParse` on submit and never a thrown `parse`; the
  message is the form's own Spanish copy, never Zod's. The server parses the same schema again.
- **An empty required field and a wrong one get different messages**: `Este campo es
  obligatorio.` for the first, whatever the field, what is wrong and an example for the second
  (`Ingresá 10 números: el código de área sin 0 y el número sin 15, por ejemplo 3515551234.`).
  `fieldProblems` (`src/components/form-problems.ts`) gives the first to every field the schema
  read as empty, so a form parses with `{ reportInput: true }` and its own messages are for wrong
  values.
- **A refusal keeps everything the user typed**, the fields that passed included.
- **One record picked from a server search is the form kit's `ComboboxField`**
  (`src/components/app-form.tsx`), as booking's patient picker: it searches as [Tables](#tables)
  says, its list opens only on the answer to the text in the box, and the record picked stays in
  the box.
- **A few fixed options are picked in place**, as a group of checkboxes (a schedule's days, a
  member's roles), never in a popover that covers what follows.
- **Several records picked from a list are the form kit's `MultiComboboxField`**: each pick a
  chip that removes it, the list searched by name, each option with a line that tells it apart,
  and its own lines for nothing to pick and for a search that finds nothing: a medical service's
  `Mensajes por WhatsApp`.
- **A piece of text the user may write in, such as a template's variable, is a chip above the
  text area** (`TextareaField`'s `inserts`): a row of `outline` `xs` buttons, each with a plus and
  the variable's name in the user's terms (`Paciente`), between the label and the box. A press
  writes it in at the cursor, over what is selected, and the focus goes back to the box after it.
  The text stays plain: no chips inside it and no dragging. The template form's chips are the
  variables its check allows (`templateVariables`): `/whatsapp/plantillas/$templateId`.
- **A `Checkbox` for a boolean submitted with the form**; a switch, once there is one, for a
  setting that takes effect on its own and reads as on or off.
- **A long form splits into titled sections**, never cards nested in cards.

**Where the error shows.** Each error sits under its field, after a `CircleAlert` mark
(`FieldProblemText`, `src/components/field-problem.tsx`), the input marked `aria-invalid` and
pointing at it with `aria-describedby`, and focus moves to the first refused field, which brings it
into view. `FormPage` does all of this: a form passes what its schema refused through `fieldProblems`
(`src/components/form-problems.ts`), and `page.showProblems` shows it. An error stays until the next
submit. There is no summary of the fields' errors: on forms this short it only repeats them.

A server refusal about one field shows the same way, under that field: `useFormAction`'s second
argument names them (`emailTaken`). A refusal about no field is the only error above the form, in an
`ErrorAlert`, and takes the focus. A refusal the page must link from keeps its own `Alert` and marks
the field: `DocumentTakenAlert`.

The pages that are only their form show one problem in an `ErrorAlert`: `/ingresar`,
`/cambiar-contrasena`, `/disponibilidad`.

## WhatsApp messages

- **A message the patient reads is a `WhatsappBubble` in a `WhatsappChat`**
  (`src/components/whatsapp-bubble.tsx`), with its line breaks kept: the template preview and its
  versions. A screen that shows what a patient will get, or got, uses them rather than plain
  text. The bubbles use WhatsApp's own light-theme colours, so the screen looks like the patient's
  phone: the clinic's in its outgoing green (`whatsapp-outgoing`) with the app's foreground text,
  the patient's white, on the sidebar's grey.
- **A conversation reads as the chat**: the patient's messages in `PatientBubble`s on one side, the
  clinic's (templates, the assistant's, staff replies) in `WhatsappBubble`s on the other, oldest
  first, under a `WhatsappDay` where the day changes (`Hoy`, `Ayer`, `Martes 10 de noviembre`). A
  clinic bubble names its `author`; every bubble's `footer` holds its time alone (`17:31`) and its
  status as WhatsApp's ticks, `WhatsappStatus` (`src/components/whatsapp-status.tsx`), named by
  its label and in a tooltip. What has not gone yet shows where the patient will get it, `pending`
  with the clock: a queued template, a reply waiting for the patient. What the patient never
  reads, such as a late reply's hint, sits beside the bubble, outside it.
- **A patient's media opens from its bubble**: under the words (`Foto`, `Archivo: estudio.pdf`,
  a voice note's transcript), an `outline` `sm` button names what it does: `Ver foto` and
  `Ver video` open a dialog over the chat, `Abrir archivo` a new tab, `Escuchar` a player in
  place. Nothing loads before the press. Once Meta deleted it, a muted line says so in the
  button's place.
- **Who answers a conversation is a state**: a `Badge` after the breadcrumbs (`Asistente`,
  `Tomada por Rita Prueba`), with `Tomar conversación` or `Devolver al asistente` in the page's
  `actions`. Each open handoff is an `info` alert above the chat, its reason as the title and
  what the assistant leaves to it as the description.

## Alerts

An `Alert` says what kind of message it is, not how loud: `variant` is required, and `Alert`
draws that variant's one icon itself.

| Variant       | For                                                               | Example                         |
| ------------- | ----------------------------------------------------------------- | ------------------------------- |
| `destructive` | An error: something went wrong                                    | `ErrorAlert`                    |
| `warning`     | Something to fix or regret                                        | `MinorPrompt`                   |
| `info`        | A state to know about, including a lock and what unlocks it       | `No se puede reprogramar`       |
| `success`     | An outcome that stays on screen, when the screen does not show it | The starting password's `Listo` |

- **A title and a description, always**: the title says what is going on in a few words, the
  description the detail and what to do, never repeating the title. `pnpm lint` enforces it
  (`ui/alert-structure`).
- **An alert is for what the screen does not already say.** A tinted box loses its meaning when
  every screen has one.
- **A page's alerts stack under its header, above what it holds** (`AlertStack`,
  `src/components/alert-stack.tsx`), one gap apart, in a fixed order: the server's refusal
  (`ErrorAlert`), then the record's own state (`ArchivedAlert`, `RecordHeader`'s `alert`), then
  the page's own (`FormPage`'s `alerts`: why a field is locked, `IncompleteAlert`). An alert is
  never inside the form or between its fields, and a page with none shows no gap.
- **One look per state**, in `alertTones` (`src/components/ui/alert.tsx`): a border at 15% of
  the state's colour, a tint at 10%, the title in its `-foreground`, the description at 80% of
  that, and the icon in the state's own colour; in dark mode the border is 25%, the tint 15%,
  and the `-foreground` a light shade (300). Every title and description keeps 4.5:1 on its tint,
  on the light page and on the dark page and card. The `Badge` of a state and the toast of its
  `type` take the same look (`/dev/patrones`, `Estados: insignias, alertas y avisos`).
- **An alert's actions sit in `AlertAction`**: one, or the two answers to the alert's question
  (`Dejar de enviar` and `Seguir enviando`), each a `link` `Button` in the title's colour, on
  the alert's right, under the text on a narrow screen (`Restaurar`, `Ver paciente`,
  `Dar turno igual`). It is a `<button>` when it does something and a `Link` through `render`
  when it goes somewhere, so a new tab still works. Nothing in the description is clickable, and
  an alert holds no other button.
- **The semantic colours are not the brand's.** `success`, `info` and `warning` are tokens of
  their own, apart from the neutral palette.
- **A toast is an alert's kind of message too.** `toast.add` takes the alert variant as its
  `type` (`type: "destructive"` for an error), and the toast draws in that variant's colours
  and icon, from the same `alertTones` and `alertIcons` the `Alert` uses
  (`src/components/ui/alert.tsx`). A new kind of toast picks one of the variants above, never
  colours of its own.

## After a submit

Which channel carries a message, and where the user lands.

| What happened                                         | Channel                                                                                                                                                                                |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The form's own check failed                           | The error display above ([Forms](#forms)).                                                                                                                                             |
| The server refused the submit                         | The same display, with copy that says what to fix and names and links what blocks it: `DocumentTakenAlert`.                                                                            |
| A likely duplicate, which may be legitimate           | A confirmation that lists the matches and saves only when confirmed: `DuplicateWarning` (`src/components/patient-duplicates.tsx`).                                                     |
| Saved, and the change shows on the screen             | No message: the page it goes back to, with the updated row or value, is the answer.                                                                                                    |
| Saved, and nothing on the screen shows it             | An `Alert` that stays: the starting password's `Listo.` (`src/routes/_app/personal/$memberId_/contrasena.tsx`).                                                                        |
| A field locked by the record's state                  | An `Alert` above the form listing every reason and what unlocks it, or saying nothing does; a lock icon alone explains nothing.                                                        |
| A condition to know before acting, found by the app   | A `warning` `Alert` on the page.                                                                                                                                                       |
| An action with no form failed, or the network dropped | A toast (`toast.add` from `#/components/ui/toast.tsx`; a submit's thrown call goes through `serverAnswer`); it disappears on its own, so it never carries something the user must fix. |

- **After a save, a form page goes back**, and the screen's data reloads (`useFormAction`). A
  create whose next step is on the new record goes there: a registered patient opens their page.
  Never navigate only to show a message.
- **A message is about one submit or one state.** A refusal of what was just submitted goes
  with the form; a state of the record (archived, incomplete) is a badge or an `Alert` on
  the page, shown to everyone who sees the record, whatever their role.

## An action that cannot run

What decides the treatment is whether the user can do anything about it. A button is never
disabled with no reason beside it: the user cannot tell why, and a disabled button is skipped by
the keyboard and by screen readers.

| Why it cannot run                                     | Treatment                                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The user's role never allows it                       | Hidden.                                                                                                            |
| A state of the record that never reverts (it started) | Hidden: a schedule's `Eliminar` shows only before its first date. Where people look for it, a short note says why. |
| A state the user can clear                            | Enabled; on use, an `Alert` or dialog lists every reason and what unblocks it. The server refuses all the same.    |

## Confirming an action

A confirmation interrupts, so it is kept for what the user cannot undo or would not expect.
It is a `ConfirmDialog` (`src/components/confirm-dialog.tsx`), never `AlertDialog` directly: a
question that names the thing, what is lost in the description, and a destructive button
repeating the action's name. It carries no `destructive` `Alert`: the dialog is already the
warning, and `destructive` means something went wrong. A `warning` `Alert` joins it only when
the loss goes beyond the record being deleted.

| Action                                     | Treatment                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Eliminar`                                 | Always confirmed: `¿Eliminar este horario?`. A record that must stay is deactivated, never deleted.                                                                       |
| `Archivar` with consequences               | Confirmed, saying what happens: `useDeactivation` gives the count of future appointments; from a form dialog, in its place.                                               |
| `Archivar` with none, `Restaurar`          | At once: it can be reversed the same way.                                                                                                                                 |
| A save that sends appointments to the list | Asked with the count, two answers and no destructive button: a time off's or a closure's `Avisar por WhatsApp` or `Guardar sin avisar` (`ConfirmDialog`'s `alternative`). |
| A hand-over that loses nothing             | Asked once, its button the default one, not destructive: a handoff's `Pasar al profesional`, which changes who answers it (`ConfirmDialog`'s `destructive={false}`).      |
