# UI guide

How every project's interface looks and behaves, one decision at a time, each with its reason. The
file is shared: it comes from [leomontigatti/stack](https://github.com/leomontigatti/stack) and
changes only there. Forms, dialogs and what follows a submit are in [ui-forms.md](ui-forms.md): read
it too before touching either.

[style-guide.md](style-guide.md) is the project's own, and holds:

- **which component plays each part** named here (the page header, the list, the form dialog, the
  empty state): this guide says what a part does, never where its code is;
- **its own names**: menu groups, the home page, the states with a badge, the screens only it has;
- **where it differs** from this guide, each with the reason. There it wins; everywhere else this
  guide does, and lint wins over both.

A screen that breaks a rule here changes when someone next works on it, not in a sweep. A rule starts
in the project that needs it and moves here when a second one wants it.

## Before building a screen

- **An existing component before new markup.** Extend one with a variant rather than copy its
  markup.
- **Tokens and variants before classes.** A colour, radius or state comes from a token or a component
  variant; `className` is for layout. A case with no token gets a one-off class, a second case gets a
  variant or a component. A new token, variant or typeface is a product decision: ask first.
- **Stop and ask when neither guide has the answer.** A new component, pattern or layout is a design
  decision: say what you would do and why. Once decided it goes in the same PR as a component, a lint
  rule where a machine can judge it, and a line in a guide.
- **Check it with the worst data a real user could enter**, not only the sample data: the longest
  name and an email with no break, a one-letter name, every optional field empty, a count of exactly
  1, no records, and more than a page of them. Look at it at 390 px and at 1440 px.

## Look

- **The theme is neutral**: grey surfaces, a near-black `primary`, Inter on Tailwind's scale with
  `text-sm` at 13px on a 20px line. A brand colour is a project's own difference.
- **Colour carries a meaning and nothing else.** `destructive`, `warning`, `info` and `success` are
  states, never the brand. A state looks the same on a badge, an alert and a toast, and its text keeps
  4.5:1 on its tint, light and dark.
- **Focus is a grey ring, for the keyboard only** (`ui/focus-visible`): a click focuses too.
- **Digits keep the font's own widths**, in amounts, tables and timers alike: never `tabular-nums`.
  A column of amounts lines up by aligning right.
- **Icons are `lucide`** with a stroke of 1.5, set once, sized by the component that holds them. A brand's own
  mark is the exception, where it stands for that brand.
- **A control is at least 24px a side** (WCAG 2.5.8): a small icon button widens what it catches, not
  what it shows. What a click acts on shows the pointer.
- **A button that shows only an icon has a tooltip and an accessible name**, a dialog's close button
  included.
- **Edges**: a field and an `outline` button have a border; a card, a list's frame and a dialog a faint
  ring; only what floats over the page has a shadow, and the page's own panel a faint one. A group of controls shares its borders, with no
  gap.

## Motion

Motion says where something came from and that something changed. It never decorates.

- **What opens zooms in from what opened it and fades, in 100ms**; a hover or a press takes 150ms; what
  slides, a sheet or the sidebar, 200ms. Rows, counts and names stay still.
- **An overlay stays mounted and keeps its content while it closes** (`ui/no-conditional-overlay`,
  `ui/no-conditional-exit-content`), so its exit plays and focus goes back to what opened it.
- **Under the system's reduced-motion setting, nothing moves.**

## Copy

The interface is in Spanish, in the user's words from [GLOSSARY.md](../../GLOSSARY.md). A screen is
used, not read: its words are the ones a person needs to act.

- **A line under a heading says what the heading does not**, never the title again. A section, a card
  or a menu item gets no line unless it carries a fact.
- **No text narrates the screen or how it was built**: no `Hacé clic en el botón para empezar`, no
  `(se actualiza en tiempo real)`. An instruction earns its place only where the user would otherwise
  get it wrong.
- **Say what happens, not how it feels.** Name the mechanism, the person or the number. No adverb a
  number or a stronger verb could replace (`fácilmente`, `rápidamente`), and no sentence that would
  fit another product unchanged.
- **Name who acts when it changes what the user expects.** An impersonal `se` stays where the actor
  does not matter.
- **A button names what it does to what**: `Crear cliente`, `Enviar presupuesto`, never a bare
  `Crear`, `Guardar` or `Aceptar` where the thing can be named. An edit's submit is `Guardar cambios`.
- **No em dash** (`ui/no-em-dash`): a period or a comma instead.
- **A missing value says so in muted text** on a record's page (`Sin teléfono`).
- **A date or a time is written by the project's one date module** (`ui/no-raw-date-format`): day
  first, on a 24-hour clock, with Spanish names, in the zone the caller passes.

## Page shell

Every signed-in screen sits in one shell: the sidebar, and beside it the page, as a rounded panel
inset on the sidebar's background.

- **The sidebar's header is the organization**, and opens the account menu: the member's name and
  email, their own settings, and past a separator `Cerrar sesión` in red. It opens beside the menu, so
  it covers no link; on a phone, below.
- **The sidebar folds to its icons** with the button at the start of the top bar, or Ctrl+B (Cmd+B on a
  Mac), and stays as each browser left it. A link's name is then in its tooltip. On a phone the same
  button opens it as a sheet, which any navigation closes.
- **Menu groups go from most used to least**: first what staff use all day, then the areas of the
  business, last `Administración`, the organization's own setup. A menu of five links or fewer shows
  no groups. A new group is a product decision: ask.
- **A new screen gets one link**, with an icon, the only thing left when the sidebar is folded. A
  detail page gets none: its parent stays current.
- **A link's count is red only for what waits on someone**, such as appointments to reschedule. The
  rest, such as unread conversations, is grey. Zero shows nothing.
- **An area of several pages is a folder**: a link with a chevron that opens its entries, never a page
  of its own. Going to one of them opens it; closed by hand, it is marked in place of its current
  entry. Its entries have no icon.
- **A link is hidden only when the screen has nothing for that role.** The menu guards nothing: the
  server decides what a member may do.
- **The top bar names the page**, and nothing below repeats it as a title or a subtitle. It holds, in
  order: the menu's button, what the page is in, the page or record's name, its state badge, and at
  the end the actions on the whole page. What it is in is its list, as a link, or its folder, as text;
  never the menu's group, which opens nothing.
- **Below 1024px, a record's page has an arrow back to its list** in place of the path, so its name
  fits. On a phone the arrow takes the place of the menu's button too. A long name is cut short.
- **The browser tab names the section, never the record**: `Clientes · clockwerk`. Its history stays on
  a shared computer.
- **The page's main action is a button, and the rest one `Acciones` menu** beside it: other things to
  do first, then past a separator `Archivar` or `Eliminar` in red. Each item leads with an icon. On a
  phone each shows only its icon, and so on a record's page below 1024px.
- **A page that is not there, or that failed to load, says so inside the shell**, as an empty state
  with one button: `Ir al inicio`, `Volver a Clientes` for a missing record, `Probar de nuevo`. With
  no shell around it, a failed page offers `Ir al inicio` too.
- **A page alone in its card**, such as sign-in, is titled by the card, on the sidebar's grey.
- **A navigation that waits shows a thin bar across the top**, only after 160ms. A page has no
  skeleton or spinner of its own.
- **A refused or missing record keeps the top bar**, with the way back to its list.

## Lists

- **A list of records is the project's one table**, at full width, with 40px rows.
- **The first cell is the record's name, and only it opens the record**, so the rest of a row can be
  selected and copied. There is no actions column: every action lives on the record.
- **On a phone the columns that matter least hide**, so the rest fits whole; it scrolls sideways only
  when it still does not.
- **A column sorts where that helps**, from its header: a faint double arrow, then up, down, and the
  list's own order again. A list the server pages sorts there, over every record.
- **One toolbar, above the table**: the search, then the filters. What shows or hides records is a
  filter, not a button in the top bar. Search text stays out of the URL: a URL ends up in logs.
- **Every filter is a button, always shown**: a plus and its name while off; once applied, its icon,
  its name and its value as a badge. Its popover lists the values, with a search box past seven, and
  ends with `Limpiar filtro`. No button clears them all. One that must hold a value has no
  `Limpiar filtro`.
- **The search says what it searches by** in its placeholder, has a button that clears it, and shows a
  spinner in the magnifier's place while a server searches. That waits 300ms for typing to pause and
  shows only the answer to the text in the box: earlier rows never stand in for it.
- **The footer counts** the rows on this page of those that match, `25 de 36 registros`, with
  `Página 1 de 2` and the pager on the right when there is more than one page. A search that stops at its best matches has no count: a muted line says there are more.
- **A state every record moves through is a column** and a filter, such as a quote that is sent, then
  accepted. Any other state is a badge beside the name, only when it is out of the ordinary: no
  `Completo`, no `Activo`.
- **A record is archived, never deactivated**: `Archivar`, `Restaurar`, `Archivado`. A list shows only
  active records, and an `Archivados` filter, off by default, adds the rest.
- **A short fixed list has no search or filters.**

## Badges

A badge's colour means what an alert's does: `warning` and `destructive` are for what changes what
someone does next. These states look the same in every project; a project lists its own beside them.

| State                         | Variant       |
| ----------------------------- | ------------- |
| `Archivado`                   | `info`        |
| `Incompleto`                  | `warning`     |
| `Sin enviar`, and what failed | `destructive` |
| `Cancelado`, and what is over | `secondary`   |

## A record's page

- **It is to read**: cards of what is known, each edited in a form dialog over the page
  ([ui-forms.md](ui-forms.md)). On a wide screen, a wide column for what the record gathers, such as
  its history, and a narrow one for its own data and the records linked to it.
- **A card has its title and at most one action**, at the title's right: `Editar`, or a plus named by
  its tooltip.
- **Each value goes under its name**, in two columns where they fit, with no icon to guess at. The name
  is small and as dark as a form's label, so only what is not known is muted: `Sin cargar`. In a table,
  away from its name, that says `Sin email`.
- **A small record inside a card is a row that opens it whole**, with no pencil. What else can be done
  with it there, such as unlinking it, is a button of its own at the row's end.
- **Whoever can't edit it sees the same page without the actions.** A list links a name only for
  someone who may open the page.
- **A page of settings is the same**: a card per setting, showing its values, each saved apart.

## Empty states

- **A page or a list with nothing to show has an empty state**, with the icon the sidebar gives its
  concept, in a dashed outline centred in the space left. Inside a form, a dialog, a menu or a card, a
  sentence is enough.
- **Its title is short, `Sin clientes`; its description says there are none yet, then how to start**:
  `Todavía no hay clientes. Empezá creando el primero.`
- **What to do next is a button in it**, the main one first and the rest `outline`, even when the top
  bar has the same button. Whoever may not do it sees only the first sentence.
- **A list with no records has no search, filters or footer.** A search that finds nothing keeps them,
  says `Sin resultados` and what to try, and offers nothing to create.
- **It says there are none only when that is true**: when every record is archived, it says there are
  no active ones and offers `Ver archivados`.

## Alerts

- **The variant says what kind of message it is, not how loud**: `destructive` for an error, `warning`
  for something to fix or regret, `info` for a state to know about, such as a lock and what unlocks it,
  `success` for an outcome the screen does not show. The variant brings its own icon.
- **An alert has a title and a description, always**, the second never repeating the first.
- **An alert is for what the screen does not already say.** A tinted box loses its meaning when every
  screen has one.
- **A page's alerts stack under the top bar, above what it holds**: the server's refusal, then the
  record's state, then the rest. None sits between a form's fields.
- **Its action is a link-style button at its right**, under the text on a narrow screen: one, or the
  two answers to its question. Nothing in the description is clickable.
- **A toast is the same kinds of message**, in the same colours, at the bottom right, over any dialog.
  It is a title, and a description when it adds something. It goes on its own, after 5 seconds, or 8
  for a failure, so it never carries something the user must fix.

## Conversations

- **The list, the chat and the contact's column are panes edge to edge**, split by borders, not cards.
- **The list stays beside the chat on a wide screen**, so a member changes conversation without going
  back. On a phone each takes the screen. A row has the contact's initials, their name, the last
  message with its status, its time, and the count of unread messages.
- **The list's few views are buttons, always shown**, one of them on, the first of them
  everything and the others with their count when there is any: `Todas`, `Sin leer`, `Ocultas`. While a search or another view is on its way the list is
  empty, as any list the server searches.
- **A conversation reads as a chat**: oldest first, opening at the newest, the contact's messages on
  the left in a `muted` bubble and ours on the right in the `default` one. What has not gone yet is an
  `outline` bubble, where the contact will get it.
- **One sender's messages in a row are a run**, each less than 5 minutes after the last, on one day, and
  on our side in one status. It has one footer, under its last message: on our side who sent it, by icon
  and name, then the time and the status as WhatsApp's ticks; on the contact's, the time.
- **A tooltip names the ticks; a message that failed, or may have, says so in a few words** beside its
  icon: `No enviado` in red, `Sin confirmar` with a warning triangle. What to do about it,
  when there is something, is the tooltip's.
- **A message that was deleted or withdrawn stays where it was** as an outlined line with the `ban`
  icon, `Mensaje eliminado`, and nothing of what it said.
- **A photo and a voice note are in the chat, in place**: a press shows the photo whole, over the
  page, and a voice note plays in its side's bubble, one at a time. A file opens in a tab of its own.
  One the project does not keep is asked for only at a press: `Ver foto` gives way to the photo.
- **A day starts with a separator**: `Hoy`, `Ayer`, the weekday within the week, else the date. The day
  of what is at the top stays there while the chat scrolls.
- **A link to one message opens the chat at it**, in the middle of the view and ringed.
- **The chat scrolls with no scrollbar**, fading at an edge with more past it. What the reader is at
  stays put whatever arrives; a button goes back to the newest message, with the count of the
  contact's messages that came meanwhile.
- **What is known of the contact sits in a column beside the chat** from 1280px. On a narrower screen a
  button in the chat's header opens it in a sheet, so it never pushes the messages down; what changes
  what sending does is said over the reply box too.
- **The reply box is always under the chat**: one row that grows, with no visible label, its name for a
  screen reader and `Escribí una respuesta` as its placeholder. Its buttons are round and inside it:
  attaching on the left; on the right the microphone, whose place the send button takes once there is
  text or a file. While recording, the box shows the time, with discarding on the left and sending on
  the right. Enter sends and Shift+Enter adds a line; by touch, Enter only adds a line.
- **An answer already written is offered in the empty box**, in grey over where one types: Tab or its
  `Usar` button puts it in, to read and change before it goes.
