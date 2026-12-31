# UI forms

Forms, dialogs, and what follows a submit. Shared, like [ui-guide.md](ui-guide.md), which says how the
two fit the project's own [style-guide.md](style-guide.md).

## Where a form opens

- **In a dialog, over the page it was opened from**, a create and an edit alike. It names the record or
  the thing (`Nuevo cliente`), and no URL changes.
- **On a page of its own when it is long or holds a list**, such as a quote with its lines. The
  project's guide names each one. What asks and answers without saving, such as sign-in, is a page too.
- **A long dialog goes in steps**: an answered one folds into its answer with `Editar`, and the button
  is `Siguiente` until the last.

## Form dialogs

- **Two widths**: the normal one, and a wide one for a form in two columns. On a phone it opens from
  the bottom, the whole width. A long one scrolls between its title and its buttons.
- **The footer holds every action**: the record's own (`Archivar`, `Restaurar`, `Quitar`) on the left,
  `Cancelar` and the submit on the right.
- **A click outside never closes it.** `Cancelar`, Escape and the close button do.
- **Closing with changes asks first**, by any of the three: `¿Descartar los cambios?`, with
  `Seguir editando` and a red `Descartar`. So does leaving the page under it, by a link, the browser's
  back or a closed tab. With nothing changed it closes at once, and while it saves nothing closes it
  or leaves the page.
- **While it saves its fields cannot change**, so what is saved is what was written.
- **A question asked from it replaces its content**, never a second dialog over it, and `Cancelar`
  goes back to the form as it was left. A record created on the way, such as a quote's new customer,
  does the same.
- **A save closes it**, the page behind shows the change, and focus goes back to what opened it, or to
  the control nearest to it when that is gone. A create whose record has a page of its own opens that page.

## Form pages

- **The actions sit in a footer that stays in view**: `Volver` on the left; `Descartar cambios`, on an
  edit with changes, and the submit on the right.
- **`Volver` goes where the browser's back goes**, so a list comes back with its filters and page. A
  save goes back too, unless what comes next is on the new record.
- **Leaving with changes asks**, by any way out: `Volver`, the sidebar, the browser's back, a closed
  tab. `Descartar cambios` asks the same.

## Fields

- **The label sits above its field and is the only thing that names it.** A hint under the field is a
  rule needed while typing.
- **A placeholder is an example, for a field whose label does not make its format obvious**: a document
  number, a licence plate, an email, an address (`Av. Colón 1234, Córdoba`). It is made up, goes with no
  `Por ejemplo:`, and never repeats the hint. A name has none: it would look filled in.
- **An optional field says `Opcional`**, muted, at the end of the label's row: no parentheses. A
  required one is unmarked, and keeps `required` on its input for a screen reader.
- **Related fields share a row, and a new subject starts a new one.** A field is as wide as what it
  holds needs; on a phone there is one column. A long form splits into titled sections, never cards in
  cards.
- **A value that cannot change here is a read-only field with a small lock**, never a disabled one. Why,
  and what unlocks it, is an alert above the form.
- **A phone is one field of ten digits**, the area code without its `0` and the number without its `15`,
  with the placeholder `3515551234` and the hint `Código de área sin 0 y número sin 15.` Every number
  asked for is Argentine, so there is no country to pick. Typing takes digits alone; a pasted number
  is cleaned to its ten (`+54 9 351 555-1234`, `0351 15 555-1234`). A number that is not Argentine,
  already saved or arriving with a conversation, shows whole and read-only, and a save keeps it.
- **A saved phone reads `351 555-1234`**: the area code, a space, and the number with its hyphen. An area
  code has two, three or four digits (`11 5555-1234`, `3547 55-1234`), so `libphonenumber-js` finds where
  it ends, never a fixed position. A number that is not Argentine reads with its country code.
- **A date is typed `dd/mm/aaaa` and a time `HH:mm`**, never in the browser's own control
  (`ui/no-native-date-input`), drawn in its language and clock.
- **A password is hidden as typed**, with an eye that shows it and no strength meter.
- **A few fixed options are picked in place**, as checkboxes; a longer list is a select that opens below
  the field. A checkbox is for a value saved with the form, a switch for a setting that takes effect at
  once.
- **One record among many is a combobox.** Its search works as a list's does. Several are a combobox
  whose picks are chips.
- **A combobox whose record can be created offers it on its last line, always**, whether or not
  something matches: `¿No está en la lista? Crear uno nuevo`. When nothing matches, the line above says
  so. The arrows and Enter reach it like any option. It opens the create form with the text typed
  already in it, and saving returns to the field with the new record picked. Whoever may not create one
  does not see the line.

## Checking a form

After GOV.UK's [validation pattern](https://design-system.service.gov.uk/patterns/validation/).

- **Validate on submit**, never while typing or as a field loses focus: a check on blur interrupts
  someone still filling the form in.
- **The submit button stays enabled with a required field empty or nothing changed**: pressing it is how
  the user learns what is missing. While saving it is disabled, with a spinner, and so are the others.
- **Each error sits under its field**, and focus goes to the first. It stays until the next submit, and
  no summary repeats it. The input is `aria-invalid` and points at it with `aria-describedby`.
- **An empty required field says `Este campo es obligatorio.`** A wrong one says what to do in a few
  words (`Ingresá 10 números.`), with no example, and never repeats the hint above it.
- **A server refusal about one field shows under that field**; any other is an alert above the form, and
  takes the focus. When a record is what blocks it, the refusal names and links it.
- **A refusal keeps everything the user typed.**
- **A likely duplicate warns under the field as it is typed**, names the record it matches, and stops
  nothing. A project where a duplicate does harm also asks on save.
- **Every `<form>` takes `method="post"` and `noValidate`** (`ui/require-post-method`,
  `ui/require-no-validate`): sent before the page hydrates, a GET puts every field in the URL.

## After an action

- **Saved, and the screen shows it**: no message.
- **Saved, and nothing shows it**: a `success` toast, or an alert when the user must read it before
  going on.
- **An action with no form failed**: a `destructive` toast, or an alert when there is something to fix.
- **Something to know before acting, found by the app**: a `warning` alert on the page.

Never navigate only to show a message.

## An action that cannot run

A button is never disabled with no reason beside it: the user cannot tell why, and the keyboard and
screen readers skip it.

- **The member's role never allows it**: hidden.
- **The record's state rules it out for good**: hidden, with a short note where people look for it.
- **The user can clear what blocks it**: enabled, and on use it lists every reason and what unblocks
  each; or disabled, with those reasons in an alert already on the page. The server refuses all the
  same.

## Confirming an action

A confirmation interrupts, so it is kept for what cannot be undone or would surprise. It is a dialog:
a question that names the thing, what is lost in the description, and a button repeating the action's
name.

- **`Eliminar` always asks**: `¿Eliminar este horario?`, its button red. A record that must stay is
  archived.
- **`Archivar` asks only when it has consequences**, and says them. With none, and `Restaurar` always,
  it runs at once.
- **What reaches someone outside asks**, such as a message to a customer: who gets it, and that it can't
  be taken back. Its button is the default one. A reply typed in a conversation does not ask.
- **It stays open, with a spinner, until the action ends**, and then closes. A failure is told in a
  toast.
- **In the middle of the screen**, on a phone too.
