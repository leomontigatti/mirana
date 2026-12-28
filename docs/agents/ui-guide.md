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
- **A button that shows only an icon has a tooltip and an accessible name.**
- **Edges**: a field and an `outline` button have a border; a card, a list's frame and a dialog a faint
  ring; only what floats over the page has a shadow. A group of controls shares its borders, with no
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
  email, their own settings, and past a separator `Cerrar sesión` in red.
- **Menu groups go from most used to least**: first what staff use all day, then the areas of the
  business, last `Administración`, the organization's own setup. A menu of five links or fewer needs
  no groups. A new group is a product decision: ask.
- **A new screen gets one link**, with an icon, the only thing left when the sidebar is collapsed. A
  detail page gets none: its parent stays current.
- **An area of several pages is a folder**: a link with a chevron that opens its entries, never a page
  of its own, open while the current page is one of them. Its entries have no icon.
- **A link is hidden only when the screen has nothing for that role.** The menu guards nothing: the
  server decides what a member may do.
- **The top bar names the page**, and nothing below repeats it as a title or a subtitle. It holds, in
  order: on a phone the menu's button, the list the record is in, the page or record's name, its
  state badge, and at the end the actions on the whole page. The browser tab carries the same name.
- **The page's main action is a button, and the rest one `Acciones` menu** beside it: other things to
  do first, then past a separator `Archivar` or `Eliminar` in red. Each item leads with an icon. On a
  phone each shows only its icon.
- **A page alone in its card**, such as sign-in, is titled by the card.
- **A navigation that waits shows a thin bar across the top**, only after 160ms. A page has no
  skeleton or spinner of its own.
- **A refused or missing record keeps the top bar**, with the way back to its list.

## Lists

- **A list of records is the project's one table**, at full width, with 40px rows.
- **The first cell is the record's name, and only it opens the record**, so the rest of a row can be
  selected and copied. There is no actions column: every action lives on the record.
- **One toolbar, above the table**: the search, then the filters. What shows or hides records is a
  filter, not a button in the top bar. Search text stays out of the URL: a URL ends up in logs.
- **Every filter is a button, always shown**: a plus and its name while off; once applied, its icon,
  its name and its value as a badge. Its popover lists the values, with a search box past seven, and
  ends with `Limpiar filtro`. No button clears them all. One that must hold a value has no
  `Limpiar filtro`.
- **A server search waits 300ms for typing to pause** and shows only the answer to the text in the
  box: earlier rows never stand in for it.
- **The footer counts**, `25 de 36 registros`, with the pager on the right when there is more than one
  page. A search that stops at its best matches has no count: a muted line says there are more.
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
- **A small record inside a card is a row that opens it whole**, with no pencil.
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
- **A list with no records has no search, filters or footer.** A search that finds nothing keeps them
  and says that nothing matches.
- **It says there are none only when that is true**: when every record is archived, it says there are
  no active ones and offers `Ver archivados`.

## Alerts

- **The variant says what kind of message it is, not how loud**: `destructive` for an error, `warning`
  for something to fix or regret, `info` for a state to know about, such as a lock and what unlocks it,
  `success` for an outcome the screen does not show. The variant brings its own icon.
- **A title and a description, always**, the second never repeating the first.
- **An alert is for what the screen does not already say.** A tinted box loses its meaning when every
  screen has one.
- **A page's alerts stack under the top bar, above what it holds**: the server's refusal, then the
  record's state, then the rest. None sits between a form's fields.
- **Its action is a link-style button at its right**, under the text on a narrow screen: one, or the
  two answers to its question. Nothing in the description is clickable.
- **A toast is the same kinds of message**, in the same colours. It goes on its own, so it never
  carries something the user must fix.

## Conversations

- **The list stays beside the chat on a wide screen**, so a member changes conversation without going
  back. On a phone each takes the screen. A row has the contact, the last message with its status, its
  time, and the count of unread messages.
- **A conversation reads as a chat**: oldest first, opening at the newest, the contact's messages on
  the left in a `muted` bubble and ours on the right in the `default` one. What has not gone yet is an
  `outline` bubble, where the contact will get it.
- **One sender's messages in a row are a run**, each less than 5 minutes after the last, on one day, and
  on our side in one status. It has one footer, under its last message: on our side who sent it, by icon
  and name, then the time and the status as WhatsApp's ticks; on the contact's, the time.
- **A day starts with a separator**: `Hoy`, `Ayer`, the weekday within the week, else the date.
- **The chat scrolls with no scrollbar**, and a button goes back to the newest message.
- **What is known of the contact sits in a column beside the chat** on a wide screen.
- **The reply box is always under the chat**: one row that grows, with no visible label, its name for a
  screen reader and `Escribí una respuesta` as its placeholder.
