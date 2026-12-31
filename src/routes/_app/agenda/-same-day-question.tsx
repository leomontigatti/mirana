import { QuestionFrame } from "#/components/dialog-question.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";
import type { BookingWarning } from "#/lib/booking-draft.ts";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";

/** Asked in the place of the form: whether the patient has one more appointment that day. */
export function SameDayQuestion(props: {
  warnings: readonly BookingWarning[];
  confirmLabel: string;
  isSaving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { isSaving } = props;
  return (
    <QuestionFrame
      title="¿Darle otro turno ese día?"
      description="El paciente ya tiene turno ese día:"
    >
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {props.warnings.map((warning) => (
          <li key={+warning.start}>
            {formatTime(warning.start, practiceTimeZone)} a{" "}
            {formatTime(warning.end, practiceTimeZone)} con {warning.practitionerName}
            {warning.kind === "overlap" && ", a la misma hora"}
          </li>
        ))}
      </ul>
      <DialogFooter>
        <Button autoFocus variant="outline" disabled={isSaving} onClick={props.onCancel}>
          Cancelar
        </Button>
        <Button pending={isSaving} onClick={props.onConfirm}>
          {props.confirmLabel}
        </Button>
      </DialogFooter>
    </QuestionFrame>
  );
}
