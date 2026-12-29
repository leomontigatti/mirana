# Style guide

The judgement calls of the interface, written with the first screens, one decision at a time,
each with the reason and a component that gets it right.

The mechanical rules live in `pnpm lint`, each message carrying its reason: `@shadcn/lint`'s
rules and the repo's `ui` plugin (`scripts/oxlint-ui-plugin.mjs`), configured in
`vite.config.ts` and tested in `tests/lint/ui-rules.test.ts`. Where they disagree with this
page, they are current. Why a linter and not only this page:
[design-system-enforcement.md](../research/design-system-enforcement.md).

What is settled already:

- The base is the components every sibling project shares (`src/components/ui/`) and their guide
  ([ui-guide.md](./ui-guide.md), [ui-forms.md](./ui-forms.md)), which the screens move to an area at a time
  ([ADR-0001](../adr/0001-stack.md)). A screen that has moved follows the shared guide; this page holds
  what is mirana's, and the rules of the screens still on shadcn/ui ([shadcn.md](./shadcn.md)).
  Moved so far: the frame, sign-in, the password, `Consultorios`, `Cierres`, `Obras sociales`,
  `Personal`, `Horarios`, `Prestaciones`, `Licencias` and `Disponibilidad` ([Screens on the shared components](#screens-on-the-shared-components)).
- **The palette is neutral greys with a near-black `primary`** (`src/theme.css`). Colour carries a
  meaning and nothing else: focus is a grey ring (`ring`), for the keyboard only, since a
  click focuses too (`ui/focus-visible`), and the semantic tokens (`destructive`, `warning`,
  `info`, `success`) are states. A state's token fills a dot, and its look on a tint is one per
  state, shared by `Badge`, `Alert` and the toast (`alertTones`, Alerts): a screen never draws them
  itself (`ui/state-colours`). A brand colour, if one comes, is never one of them.
- **The type is Inter on Tailwind's scale, with `text-sm` at 13px** on a 20px line (`src/styles.css`). Rows stay 40px. Numbers are
  proportional, the font's own (`ui/no-tabular-nums`).
- **Icons are `lucide` at a stroke of 1.5**, set once for every icon in `src/styles.css`, and sized by
  the component that holds them (`size-4`; `ui/no-icon-stroke`). The one brand's mark lucide
  leaves out, WhatsApp's logo, is `WhatsappIcon` (`src/components/whatsapp-icon.tsx`, Simple
  Icons', filled), where an icon stands for WhatsApp itself: its sidebar link, a reply typed in
  the WhatsApp app.
- **Whatever a click acts on shows the pointer**, by one rule in `src/styles.css`
  (`ui/no-cursor-class`).
- **A control is at least 24px a side** (WCAG 2.5.8, `ui/hit-slop`): a small icon button widens
  what it catches rather than what it shows, as the sidebar's actions do.
- The UI is Spanish; the copy is written with the user's terms from `GLOSSARY.md`
  (the `ui:` values), not with code identifiers.
- **Tokens and variants before classes.** A colour, radius or state comes from a token or a
  component variant, and `className` is for layout. A component in `src/components/shadcn` keeps
  its look: pick a `variant` or `size` (`shadcn/no-restyle`). A case with no token
  gets a one-off class; a second case gets a variant or a component. A new token, variant or
  typeface is a product decision: ask before adding one.
- **A record is archived, never deactivated**: `Archivar` takes it out of use and `Restaurar`
  brings it back; its badge says `Archivado` or `Archivada`, and a message about it `está
  archivado` (GLOSSARY.md, `inactive`). A list shows only active records; its `Archivados` (or
  `Archivadas`) filter, off by default, adds the archived ones (`archivedFilter`,
  `src/components/filter-groups.ts`). An archived record's page says so in an `info` alert
  above the form (`Paciente archivado`, `ArchivedAlert`), with `Restaurar` as its action for whoever
  may restore it, and what someone else can do instead for the rest. Every record page has it,
  through `activeRecord`'s `archived` (its title and what
  archiving it changes); a form dialog's record shows `Restaurar` in its footer instead.

- **An existing component before new markup.** Look in `src/components/shadcn` and the shared
  components in `src/components/` ([codebase-map.md](./codebase-map.md#layout)) before writing
  one; extend one with a variant rather than copy its markup. A shadcn component the screen
  needs is added with the CLI ([shadcn.md](./shadcn.md)), never written by hand.
- **Stop and ask when the guide has no answer.** A screen that needs a component, a pattern or
  a layout this page and the shared components do not cover is a design decision, not an
  implementation detail: stop and ask the user before building it, with what you would do and
  why. Once decided, it goes in the same PR as a component, a lint rule where a machine can judge
  it, and a line here, so the next screen finds it.

## Screens on the shared components

What mirana adds to the shared parts, for the screens that have moved:

- **A small record that nothing else shows opens in its dialog from the list**, with no page of its
  own: a room, a closure, an insurer, a medical service, a schedule, a time off. Its name in the list is `RecordName`, `useRecordDialog`
  (`src/hooks/use-record-dialog.ts`) says which one is open, and `Archivar`, `Restaurar` (`ArchiveButton`) or
  `Eliminar` is at the start of the dialog's footer. The office has no page either: `Acciones` >
  `Datos de la sede` in `Consultorios` opens its dialog. A person has a page, `/personal/$memberId`.
- **A form is `SaveForm` with `useSave`**, in a dialog with `useDialogForm`. A question asked from it is
  `DialogQuestion` (`src/components/dialog-question.tsx`), in the form's place. A second form,
  such as a schedule's last day, does the same (`useInPlace`).
- **What belongs to a practitioner opens from the list of them** (`PractitionerList`): `Horarios` and
  `Prestaciones`, whose lists are each practitioner's own page.
- **A closure and a time off share `RangeEntryDialog`.**
- **`Disponibilidad` asks in one card and answers in a card a day.**
- **The form's texts come from the server's schema** (`schemaProblems`, `src/components/form-problems.ts`),
  and an edit of a record others may be editing sends only what changed (`withEdits`, `src/lib/with-edits.ts`).
  One opened from a list's row is refused when it changed since (`changedMeanwhile`, `src/lib/changed-meanwhile.ts`).
- **`Archivar`, `Restaurar` and `Eliminar` tell a refusal in a toast** (`useToastAction`), and the first
  two ask before losing what was typed (`useArchivableForm`).
- **A list of records that are archived is `useArchivableList`**, which adds the `Archivados` filter,
  and its empty state `EmptyRecords` (`src/components/archived.tsx`), which offers `Ver archivados` when
  every record is.
- **A loader's refusal is a page that failed to load** (`loaded`, `src/lib/loaded.ts`), unless the screen
  has something better to say, as `Personal` does to whoever is no admin.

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
  `mirana deja de enviar y recibir mensajes de WhatsApp hasta que conectes un número de
  nuevo.`, never `Desconectá tu WhatsApp fácilmente.` No adverb that a number or a stronger verb
  could replace (`fácilmente`, `rápidamente`, `simplemente`), and no sentence that would fit
  another product unchanged.
- **Name who acts when it changes what the user expects**: mirana, the patient, the
  practitioner or `vos`. `No le llega al paciente.` says who does not get the message; a bare
  `se envía` leaves the reader asking who sends it. An impersonal `se` stays where the actor does
  not matter (`Todavía no se envió a Meta`).
- **No em dash in copy** (`ui/no-em-dash`): a period or a comma instead, and an empty
  value shows nothing unless its screen's rule says otherwise.

## Page shell

Every signed-in screen sits in the shared frame (`AppFrame`, `src/routes/_app.tsx`): how the menu, the
account menu and the top bar look and behave is in [ui-guide.md](./ui-guide.md). What is mirana's:

- **Every role opens on the calendar**: `/` goes to `/agenda`.
- **A new screen gets one link in the sidebar**, in `src/components/app-nav.ts`, in the group that
  fits: `Día a día` for what reception uses all day, `Profesionales` for what a practitioner sets
  up, `Administración` for the organization's own setup. A detail page gets no link: its parent
  stays current. A new group is a product decision: ask.
- **The one folder is `WhatsApp`**, with `Configuración` and `Plantillas`.
- **A link is hidden only when the screen has nothing for that role.** The menu spares a click and
  guards nothing: the screen's server functions decide what a member may do.
- **`A reprogramar` counts in red**: each one waits on someone. The unread notifications are a red dot on
  the organization and a red count on `Notificaciones`, in its menu.
- **`PageHeader` takes what a page shows of itself beyond its name**: `actions`, the buttons that act on
  the whole page, at the top bar's end (their own icon, alone on a phone); and `status`, its record's
  `Badge`, right after the name. A state of the record to know about, such as why a conversation was
  handed off, is an alert (Alerts).
- **A refused detail page keeps its top bar**, above the refusal's `ErrorAlert`, with the
  way back to its list: `/conversaciones/$conversationId`.
- **A page under a section names itself in its route's `staticData.crumbs`**: `fixedCrumbs` for a fixed
  name, a `Crumbs` component with `PageCrumbs` when it is a record's (`src/components/app-top-bar.tsx`).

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

The edges are shadcn's own, as its components write them (`ui/edge-tokens`):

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
(`ui/motion-tokens`):

| Duration | For                                                                |
| -------- | ------------------------------------------------------------------ |
| 100ms    | What opens: a menu, a select, a popover, a dialog                  |
| 150ms    | A hover, a press, a focus, a sheet's overlay (Tailwind's default)  |
| 200ms    | What slides: a sheet, the sidebar, the chat's scroll-to-end button |

- **What opens zooms in from what opened it and fades**; what closes fades. A folder opens at once.
  Nothing else moves: rows, counts
  and a record's name between pages stay still.
- **An overlay stays mounted and keeps its content while it closes**, so its exit plays and focus
  goes back to what opened it: a dialog, sheet or popover opens through `open`, never on a
  condition (`ui/no-conditional-overlay`), and what it shows is kept until it has closed
  (`ui/no-conditional-exit-content`).
- **Under the system's reduced-motion setting, nothing moves**: every animation and transition
  ends at once.

## Empty states

- **A page or a list with nothing to show is `EmptyState`** (`ui/no-raw-empty`), with the icon
  the sidebar gives its concept, in a dashed outline centred in the space the page leaves. Inside a form, a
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
  the empty state says `No hay pacientes activos` and offers `Ver archivados`: `/pacientes` once every
  record is archived.

## Tables

- **A list of records is `DataTable`** (`ui/no-raw-table`): `useClientDataTable` when the loader
  sends the whole list, `useServerDataTable` when a list can grow without limit, so the server
  searches and pages it.
- **Every list looks alike unless a screen says otherwise**: its first cell is `RowName`
  (`data-table.tsx`), the only way a list links a row: its name or link and its states beside the
  name. An avatar with up to two initials (`avatar`) and a `detail` line under the name (a
  template's timing) are each a deliberate choice, off by default.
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

- **By default, a create or an edit is a page of its own**, `FormPage` (`ui/no-raw-form`), never
  in a list, a card or a side panel. The exceptions are [Form dialogs](#form-dialogs).
  `CreateButton` opens a create, with a leading plus: in the `PageHeader`'s
  `actions`, at the end of the top bar, and again in the list's `EmptyState`.
- **A warning about a form goes in `lead`**, above it.
- **A create's submit button names the thing**: `Crear prestación` (`ui/create-names-thing`).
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
  leads elsewhere has that link as its action (`Probar`): `/whatsapp/configuracion`. Its first
  section bends this ([#598](https://github.com/leomontigatti/mirana/issues/598#issuecomment-7742908319)):
  `Estado del asistente` is an `Accordion`, one item per requirement, open while it is not met,
  each a sentence on what happens meanwhile and then `Ver prestaciones, personal y horarios.`,
  only the page names linked, underlined, turning `primary` on hover, as shadcn's `item` links
  its description. The number's details and its button sit in the number's item, and the handoff
  contacts have no section of their own: their item links to their page.
- **A record's page is its edit form**, the model being a template's
  (`/whatsapp/plantillas/$templateId`); the patient's, to read, is the exception (below). The list's name opens it: no `Editar`. Its fields are
  the create's, in the same order, so a create and an edit look alike.
- **The breadcrumbs name the record, with its state badge after them** when there is one
  (`ArchivedBadge`, which shows none on an active record),
  and its actions at the end of the top bar in one `Acciones` menu (`activeRecord`'s `menu`,
  `src/components/admin-form.tsx`), only its icon on a phone or, on a record's page, below 1024px: what else it does first, such as
  `Ver conversación`, then, past a separator, `Archivar` in red or `Restaurar`, or `Eliminar`. Its
  items each lead with a `lucide` icon: `PlusIcon` for a create, `ArchiveIcon` and
  `ArchiveRestoreIcon`, `Trash2Icon` for `Eliminar` or `Quitar`. One
  that asks first keeps asking: its dialog sits outside the menu (`useDeactivation`). The browser tab
  names the page as its breadcrumbs do: the record's name on its page (`pageHead`, `src/lib/page-title.ts`).
- **A patient's page is to read**, in cards (`RecordCard`, `src/components/record-card.tsx`), each
  edited in a [form dialog](#form-dialogs) over it: on the left `Próximo turno`, with
  `Cancelar turno` and `Reprogramar`, then `Actividad`; on the right `Datos`, `Cobertura` (the one
  they have, or `Particular`), `Responsables` and `Editores`, whose rows open the question that
  removes one for an admin only. On a phone they stack, `Actividad` last. A card's
  one action sits at its title's right: `Editar`, or a `+` named by its tooltip (`AddButton`). A
  small record in a card is a row that opens its dialog whole (`RecordRow`), whose footer has
  `Quitar`. `Actividad` lists the `Turnos`, upcoming first, and for an admin, in a second tab, the
  `Cambios`, each a line of `Trace` opening on its detail; a cleared value is `sin dato`. A missing
  value says so in muted text (`Sin documento`), and a check or an X after a phone says whether
  the messages go to it (`RecipientMark`). `Nuevo turno` sits beside `Acciones`, also an icon on a
  phone.
- **Who can't edit the record sees its badge and its lists**, with no form. Its
  list's name cell links only for someone who may open the page, and is plain text otherwise.
- **A page that is only its form stays as it is**: `/ingresar` and
  `/cambiar-contrasena`.

## Form dialogs

The exception to a page of its own: a create and an edit in a `FormDialog`
(`src/components/form-dialog.tsx`) over the list the record lives in. Only the records listed
here take one; a new one is a product decision, added to this list first.

- **A record qualifies when it is small and lives only in its parent's list**: a few short fields,
  no list of its own, no history worth a page, nothing that links to it. Anything bigger stays a page:
  a dialog cannot hold tabs, a long form, or a list, and a page can be linked and gone back to.
- **Today: an appointment's forms** (`Nuevo turno`, `Sobreturno`,
  `Editar`, `Reprogramar`, `Cancelar turno`) over `/agenda` and `/a-reprogramar`, whose
  descriptions name the appointment, and **a patient's** data, coverage and guardians.
- **A long one goes in steps** (`advance`), as booking: an answered one folds into its answer with
  `Editar`, and the submit is `Siguiente` until the last.
- **`Cancelar turno` closes by `Volver`** (`closeLabel`).
- **The list opens it**: the row's name is a button (`RowName`'s `onOpen`) that looks like the
  other lists' links, and `CreateButton`'s `onClick` opens an empty one. No URL changes.
- **Its title is the record's name with its state badge**, like a record's page, and a create's
  is the thing (`Nuevo consultorio`). The description says what it holds.
- **The fields stack in one column**, in the create's order; a `wide` one pairs its halves.
- **The footer holds every action**: the record's state action (`Archivar` in red or
  `Restaurar`) on the left; `Cancelar` and the submit, named as on a page, on the right. No
  `Acciones` menu: there is room for the one action a small record has.
- **A question asked from it replaces its content**, never a second dialog over it
  (`FormDialog`'s `question`): `Cancelar` goes back to the form as it was left.
- **Closing drops what it holds**, by `Cancelar`, Escape or the close button, with no question
  first: it holds a few fields, and nothing else is lost. A click outside does not close it.
- **A save or a state change closes it**, and the list reloads behind it. Focus goes back to what
  opened it, or to its card's title when that is gone (`useFormDialog`). A refusal shows above
  the fields, or under the field it names, with focus on the first problem, as on a page.

## Forms

What a form checks and when, after GOV.UK's
[validation pattern](https://design-system.service.gov.uk/patterns/validation/) and the rules
carried over from en-escena.

- **A form's values live in `useAppForm`** (`ui/no-uncontrolled-input`): each field is a
  `form.AppField` with one of its field components, and a form needing a new kind adds one
  there. The pages
  that are only their form (`/ingresar`, `/cambiar-contrasena`) are the
  exception: they read the form's `FormData` on submit and show one problem in an `ErrorAlert`,
  with no per-field errors or unsaved changes for the form kit to hold. Their inputs stay
  uncontrolled, so what the browser autofills or a user types before hydration is what submits.
- **A field is `Field` with a `FieldLabel`** (`ui/no-bare-label`), the label above the input.
- **A value the form shows but cannot change is a read-only field**, `TextField`'s `readOnly`,
  never a disabled input or plain text: it keeps the field's place and label, on the sidebar's
  background (`bg-sidebar`), its label and value muted, with a small lock (`size-3`) at its end;
  a read-only select (`SelectField`'s `readOnly`) or combobox shows the lock in place of its
  chevron. The lock says only that
  it is locked; why, and what unlocks it, is an `Alert` above the form (Alerts), never the
  field's hint.
- **A rule the user needs while typing is a hint under the field**: a `FieldDescription`, with
  the input's `aria-describedby` pointing at it: `PhoneField` (`src/components/phone-field.tsx`).
- **A person's phone is the form kit's `PhoneField`**, never a text field: a select of two
  options, `🇦🇷 +54` (the default) and `Otro`, joined to the number. With `🇦🇷 +54` the number is
  10 digits, the area code without its `0` and the number without its `15`, with the placeholder
  `3515551234` and the hint `Código de área sin 0 y número sin 15.`; with `Otro` it is the whole
  international number, checked only as E.164 (a `+` and 8 to 15 digits). In this project
  `Otro` has the hint `Con el código de país, como en WhatsApp: +59899123456.`, since every phone is reached
  by WhatsApp. Only the hint and the refusal of a wrong Argentine number name the `0` and the
  `15`; everywhere else a phone shows as stored, in E.164 with no spaces (`+5493515551234`).
  Every phone a person is reached at takes it: a
  patient's, a guardian's and the organization's `Teléfono para urgencias`; only a search box
  reads a phone typed as text. In a patient's `Contacto` it is a `half` beside the address, with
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
  nacimiento`, then `Tipo de documento` · `Número de documento`, then `Domicilio` · `Teléfono`
  (in `Contacto`); a quick registration has only `Nombre` · `Apellido` · `Teléfono`. A
  child that is no field (a section, an alert, a line of text) takes the whole row; a section is a
  `FormGrid` of its own, inside the form's. What a missing
  field means for the record is an `Alert` above the form, not a section's description: a
  patient with no birth date (`IncompleteAlert`).
- **An option that needs a mark, such as a colour's swatch, is a `MarkedSelectField`**, which
  shows the mark beside each option and inside the box; any other choice from a list is a
  `SelectField` (`ui/use-option-select`), its options as data, its list opening below the box,
  never over it.
- **A checkbox is a horizontal `Field` with `className="w-fit"`**, the box before its label:
  without `w-fit` the label fills the row, and a click on the empty space ticks the box.
  A group of them is a `FieldSet` with a `FieldLegend variant="label"`, and its boxes in a
  `FieldGroup data-slot="checkbox-group"`.
- **A date is a `DateField` and a time a `TimeField`**, two fields side by side, never the
  browser's own, drawn in its language and clock (`ui/no-native-date-input`), typed as `dd/mm/aaaa`
  and `HH:mm`. A date or a time shown to a person is written by `src/lib/dates.ts`
  (`ui/no-raw-date-format`): day first, on a 24-hour clock, with Spanish names, in the zone the
  caller passes, never the process's or the browser's.
- **An optional field says so; a required one is unmarked.** Every form-kit field a user may leave
  empty takes `optional`, which puts a muted `Opcional` at the end of its label's row (`FormFieldLabel`,
  `src/components/form-fields.tsx`), never `(opcional)` typed into the label and never an
  asterisk on a required one. A required field keeps `required` on its input.
- **A password is a `PasswordField`** (`PasswordInput` on a page that reads its `FormData`,
  `src/components/password-input.tsx`): hidden as typed, with an eye at its end that shows it,
  and no strength meter. A password takes only what a keyboard types without accents
  (`hasPlainCharacters`, `src/lib/password-change.ts`): no space, accented letter, `ñ` or emoji,
  refused with `Usá solo letras sin tilde ni eñe, números y signos, sin espacios.`
- **Every `<form>` takes `method="post"` and `noValidate`** (`ui/require-post-method`,
  `ui/require-no-validate`). Submitted before hydration, a GET puts every field, a password
  included, in the URL and the logs; the browser's own popups speak its language and run before
  the form's check. `required` stays on the input for what it tells a screen reader.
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
- **One record picked by typing is the form kit's `ComboboxField`**
  (`src/components/combobox-fields.tsx`), over a server search, as booking's patient, or a held
  list (`options`), as its practitioner. A search works as [Tables](#tables) says, its list
  opens only on the answer to the text in the box, and the pick stays there. `create` links to
  a new record.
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

The pages already on the shared parts (`/ingresar`, `/cambiar-contrasena`) follow [ui-forms.md](ui-forms.md) instead.

## WhatsApp messages

- **A message the patient will read is a `WhatsappBubble` in a `WhatsappChat`**
  (`src/components/whatsapp-bubble.tsx`), with its line breaks kept: the template preview and its
  versions, and the assistant's test chat. A screen that shows what a patient will get, or got, uses
  them rather than plain text; the inbox's conversation is the chat below. The bubbles use WhatsApp's own light-theme colours, so
  the screen looks like the patient's phone: the clinic's in its outgoing green
  (`whatsapp-outgoing`) with the app's foreground text, the patient's white, on the sidebar's grey.
- **A conversation reads as a chat on shadcn's `message`, `bubble` and `message-scroller`**
  (`-chat.tsx`, Leo's pick in [#605](https://github.com/leomontigatti/mirana/issues/605#issuecomment-7714976246)):
  oldest first, the patient's on the left in a `muted` bubble, the clinic's (templates, the
  assistant's, staff replies) on the right in the `default` one, opening at the newest message. A
  run is a `MessageGroup`, with no avatar and no header: one sender's messages in a row, each less
  than 5 minutes after the last, on one day, and on the clinic's side in one status (Leo's rule).
  Its last message carries the run's one footer: on the clinic's side who sent it, the `user`,
  `bot` (the assistant and its templates) or WhatsApp's logo (`WhatsappIcon`, a reply typed in the
  WhatsApp app) and the name (`Rita Prueba`, `Desde WhatsApp`,
  `Asistente`), a `dot`, the latest time alone (`17:31`) and the run's status as WhatsApp's ticks,
  `WhatsappStatus`, named by its label and in a tooltip; on the patient's, the latest time alone.
  An edited message within a run says `Editado` in a footer of its own. A day's separator is shadcn's `marker`, `separator` variant:
  `Hoy`, `Ayer`, the weekday within the week, else the date. What
  has not gone yet shows where the patient will get it, in an `outline` bubble with the clock: a
  queued template, a reply waiting for the patient. What the patient never reads, such as a late
  reply's hint, sits under the bubble, outside it; an opt-out's decision is a `warning` alert as wide
  as the chat, unnamed when the header names that patient alone. A withdrawn reply stays where it
  was as an `outline` bubble, `Respuesta retirada` with the `ban` icon and its writer's footer.
- **The chat scrolls inside its card with no scrollbar**, fading at an edge with more past it as
  the sidebar does, with the day scrolled into held at its top as its separator, so the
  next one scrolling up meets it. The card
  grows into what the screen leaves it: the page bounds it, not a `calc` of the chrome.
- **A patient's media opens from its bubble**: under the words (`Foto`, `Archivo: estudio.pdf`,
  a voice note's transcript), an `outline` `sm` button names what it does: `Ver foto` and
  `Ver video` open a dialog over the chat, `Abrir archivo` a new tab, `Escuchar` a player in
  place. Nothing loads before the press. Once Meta deleted it, a muted line says so in the
  button's place.
- **A conversation's state is its `Detalles`**, a card in a fixed column beside the chat
  (`lg:w-80`), above it on a phone, its sections divided by borders (`divide-y`): who answers,
  with `Devolver al asistente`; the window as a badge (`success` `Abierta · Quedan 20h 14m`,
  `secondary` `Cerrada`, and under it, as muted text, that a reply then waits behind the reopen
  template); the open handoffs. A handoff's actions sit in an icon-only `ghost` `⋯`
  `DropdownMenu` at the end of its row, each behind its confirm dialog. The side column and the
  per-row `⋯` are Leo's pick in
  [#605](https://github.com/leomontigatti/mirana/issues/605#issuecomment-7714976246).
- **The reply's box is always in the chat card's footer** (#605): a one-row
  `InputGroupTextarea` that grows, the send icon `Button` beside the group, outside it. A group
  looks disabled only when its control is, not when its button is. A held reply the reader may
  send is grey text in the empty box, a `Kbd` (`outline`) `Tab` after it; Tab puts it in, the one
  key handler outside `src/components/shadcn/` (`ui/no-key-handler` off at that line). The box is
  the exception to Forms' label and placeholder: no visible label and no description, its name
  only for a screen reader (`aria-label` `Respuesta`), and its placeholder the instruction
  `Escribí una respuesta` rather than an example. Leo's call on #605's PR.

## Badges

- **A badge only shows a state out of the ordinary**: an archived record (`ArchivedBadge`), an
  incomplete patient, a minor, a patient without WhatsApp. The regular state has none: no `Activo`
  badge, no `Estado` filter, since a list already shows only active records.
- **A state is a `Badge` beside the name**, never ` · Archivado` in the text
  (`ui/no-status-column`).
- **A badge's colour means what an alert's and a toast's does, and looks the same**: the
  `warning` badge is the `warning` alert's border, tint and text (Alerts). `warning` and
  `destructive` are for what changes what someone does next, and neutral for the rest. On the
  calendar, colour says which practitioner, so a status there is an icon.

| State                                         | Variant       |
| --------------------------------------------- | ------------- |
| `Cancelado`, `Atendido`                       | `secondary`   |
| `Archivado`, `Archivada`, as its page's alert | `info`        |
| `Sin WhatsApp`, `Menor de edad`               | `info`        |
| `Sobreturno`                                  | `outline`     |
| `Incompleto`                                  | `warning`     |
| `Ausente`, `Turnos a reprogramar` count       | `destructive` |

## Alerts

An `Alert` says what kind of message it is, not how loud: `variant` is required, and `Alert`
draws that variant's one icon itself.

| Variant       | For                                                               | Example                         |
| ------------- | ----------------------------------------------------------------- | ------------------------------- |
| `destructive` | An error: something went wrong                                    | `ErrorAlert`                    |
| `warning`     | Something to fix or regret                                        | `MinorPrompt`                   |
| `info`        | A state to know about, including a lock and what unlocks it       | `No se puede reprogramar`       |
| `success`     | An outcome that stays on screen, when the screen does not show it | The starting password's `Listo` |

- **A title and a description, always** (`ui/alert-structure`), the description never repeating
  the title.
- **An alert is for what the screen does not already say.** A tinted box loses its meaning when
  every screen has one.
- **A page's alerts stack under its header, above what it holds** (`AlertStack`,
  `src/components/alert-stack.tsx`), one gap apart, in a fixed order: the server's refusal
  (`ErrorAlert`), then the record's own state (`ArchivedAlert`, `RecordHeader`'s `alert`), then
  the page's own (`FormPage`'s `alerts`: why a field is locked, `IncompleteAlert`). An alert is
  never inside the form or between its fields, and a page with none shows no gap.
- **One look per state**, in `alertTones` (`src/components/shadcn/alert.tsx`), shared by the `Badge`
  of a state and the toast of its `type`: every title and description keeps 4.5:1 on its tint,
  light and dark.
- **An alert's actions sit in `AlertAction`**: one, or the two answers to the alert's question
  (`Dejar de enviar` and `Seguir enviando`), each a `link` `Button` in the title's colour, on
  the alert's right, under the text on a narrow screen (`Restaurar`, `Ver paciente`,
  `Dar turno igual`). It is a `<button>` when it does something and a `Link` through `render`
  when it goes somewhere, so a new tab still works. Nothing in the description is clickable, and
  an alert holds no other button.
- **A toast is an alert's kind of message too**: `toast.destructive`, `success`, `info` or
  `warning` (`src/components/ui/toast.ts`), never colours of its own.

## After a submit

Which channel carries a message, and where the user lands.

| What happened                                         | Channel                                                                                                     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| The form's own check failed                           | The error display above ([Forms](#forms)).                                                                  |
| The server refused the submit                         | The same display, with copy that says what to fix and names and links what blocks it: `DocumentTakenAlert`. |
| A likely duplicate, which may be legitimate           | A confirmation that lists the matches and saves only when confirmed: `DuplicateWarning`.                    |
| Saved, and the change shows on the screen             | No message: the page it goes back to, with the updated row or value, is the answer.                         |
| Saved, and nothing on the screen shows it             | An `Alert` that stays: the starting password's `Listo.`                                                     |
| A field locked by the record's state                  | An `Alert` above the form with every reason and what unlocks it; a lock icon alone explains nothing.        |
| A condition to know before acting, found by the app   | A `warning` `Alert` on the page.                                                                            |
| An action with no form failed, or the network dropped | A toast (`toast`, or `serverAnswer` for a submit's throw): it goes on its own, so never what to fix.        |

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

| Action                                     | Treatment                                                                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Eliminar`                                 | Always confirmed: `¿Eliminar este horario?`. A record that must stay is archived, never deleted.                                       |
| `Archivar` with consequences               | Confirmed, saying what happens, such as the count of future appointments (`useDeactivation`); from a form dialog, in its place.        |
| `Archivar` with none, `Restaurar`          | At once: it can be reversed the same way.                                                                                              |
| A save that sends appointments to the list | Asked with the count and two answers, neither destructive: `Avisar por WhatsApp`, `Guardar sin avisar` (`alternative`).                |
| A hand-over that loses nothing             | Asked once, its button the default one, not destructive: a handoff's `Pasar al profesional` (`ConfirmDialog`'s `destructive={false}`). |
