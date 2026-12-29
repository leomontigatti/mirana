import { CheckIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { FormGrid } from "#/components/app-form.tsx";
import { FormDialog, refusalAction, useFormDialog } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import type { FieldProblem } from "#/components/form-problems.ts";
import { alertTones } from "#/components/shadcn/alert.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import {
  asksBookingTime,
  bookingSteps,
  nextBookingStep,
  refusedAt,
  stepStateOf,
} from "#/lib/booking-draft.ts";
import type { BookingProgress, BookingStep, BookingValues } from "#/lib/booking-draft.ts";
import type { PatientIdentity } from "#/organization/patients.ts";
import { cn } from "cn";

import { bookingTitle, useBooking } from "#/routes/_app/agenda/-booking.tsx";
import type { BookingSetup } from "#/routes/_app/agenda/-booking.tsx";
import {
  BookingStepFields,
  placedAt,
  stepProblem,
  stepTitles,
  useBookingAnswers,
} from "#/routes/_app/agenda/-booking-wizard-steps.tsx";
import { NewPatientDialog } from "#/routes/_app/agenda/-new-patient.tsx";
import { pickedPatient } from "#/routes/_app/agenda/-patient-picker.tsx";

// Booking in a dialog, a step at a time. Every step is on screen: an answered
// one folds into its answer with an `Editar`, so the summary builds up as the
// steps are answered, and the last one confirms. The patient search's
// `Crear uno nuevo.` puts the patient's form in its place; registering brings
// the patient back, picked, and cancelling comes back too, the booking as it was.

export function BookingWizard(props: {
  dialog: FormDialogControl;
  setup: BookingSetup;
  onBooked: () => void;
}) {
  const { dialog } = props;
  // As it opened: the practitioners read again meanwhile would change the steps under the user.
  const [setup] = useState(props.setup);
  const overbooking = setup.overbooking !== null;
  const booking = useBooking(setup, {
    showProblems: (problems) => dialog.showProblems(problems),
    clearProblems: dialog.clearProblems,
    done: () => {
      dialog.hide();
      props.onBooked();
    },
  });
  const { refusal } = booking.answer;
  const answers = useBookingAnswers(booking);
  const { steps, step, setStep } = useSteps(setup, answers.values, refusal);
  const registration = useFormDialog();

  const advance = () => {
    if (step === "confirm") {
      return false;
    }
    // Read from the form, not the render: a pick moves on before it renders.
    const held = booking.form.state.values;
    const problem = stepProblem(step, held, overbooking ? { working: answers.working } : null);
    if (problem) {
      dialog.showProblems([problem]);
    } else {
      dialog.clearProblems();
      setStep(nextBookingStep(steps, held, overbooking));
    }
    return true;
  };
  const edit = (edited: BookingStep) => {
    dialog.clearProblems();
    setStep(edited);
  };
  const pickRegistered = (patient: PatientIdentity) => {
    booking.form.setFieldValue("patient", pickedPatient(patient));
    registration.hide();
    advance();
  };
  return (
    <>
      <FormDialog
        dialog={dialog}
        covered={registration.open}
        form={booking.form}
        action={refusalAction(booking.pending, refusal, booking.clearAnswer)}
        title={bookingTitle(setup.overbooking)}
        description={describe(setup, steps, answers.values)}
        submitLabel={submitLabelOf(step, overbooking)}
        advance={advance}
        wide
      >
        <div className="flex flex-col">
          {steps.map((one, index) => (
            <StepSection
              key={one}
              number={index + 1}
              step={one}
              state={stepStateOf(one, step, answers.values, overbooking)}
              answer={answers.answers[one]}
              last={index === steps.length - 1}
              onEdit={() => edit(one)}
            >
              <BookingStepFields
                step={one}
                booking={booking}
                answers={answers}
                onPicked={advance}
                onNewPatient={() => registration.show()}
              />
            </StepSection>
          ))}
        </div>
      </FormDialog>
      {registration.mounted && (
        <NewPatientDialog
          key={registration.opening}
          dialog={registration}
          onRegistered={pickRegistered}
        />
      )}
    </>
  );
}

/** The steps asked and the one open; a refusal about an earlier step's field goes back to it, where it shows. */
function useSteps(setup: BookingSetup, values: BookingValues, refusal: FieldProblem | null) {
  const overbooking = setup.overbooking !== null;
  const asks = {
    patient: setup.patient === null,
    practitioner: setup.practitioners.length !== 1,
    time: asksBookingTime(setup.from, values, overbooking),
  };
  const [progress, setProgress] = useState<BookingProgress>(() => ({
    step: nextBookingStep(bookingSteps(asks), values, overbooking),
    reopened: [],
  }));
  const [shownRefusal, setShownRefusal] = useState(refusal);
  if (refusal !== shownRefusal) {
    setShownRefusal(refusal);
    setProgress(refusedAt(progress, refusal?.field ?? ""));
  }
  return {
    steps: bookingSteps(asks, progress.reopened),
    step: progress.step,
    setStep: (step: BookingStep) => setProgress((last) => ({ ...last, step })),
  };
}

function submitLabelOf(step: BookingStep, overbooking: boolean): string {
  if (step !== "confirm") {
    return "Siguiente";
  }
  return overbooking ? "Dar sobreturno" : "Dar turno";
}

/** What no step asks: the patient, or the time a clicked cell fixed; otherwise where the booking's room comes from. */
function describe(
  setup: BookingSetup,
  steps: readonly BookingStep[],
  { patient }: BookingValues,
): string {
  const { from, overbooking } = setup;
  // Asked again after a refusal, the step says who it is for.
  if (patient && !steps.includes("patient")) {
    return `Para ${patient.name}. El consultorio sale del horario del profesional.`;
  }
  if (from && !steps.includes("when")) {
    return placedAt(from.start, from.roomName);
  }
  return overbooking
    ? "Un turno encima de otro o fuera del horario del profesional."
    : "El consultorio sale del horario del profesional.";
}

/**
 * Takes the user into a step as it opens: its first field, or the week of free
 * times, unless a refusal took them to its field. A frame later: the pick that
 * moved on closes its list first, which drops the focus.
 */
function focusFirst(fields: HTMLDivElement | null) {
  const frame = requestAnimationFrame(() => {
    if (!fields?.contains(document.activeElement)) {
      fields
        ?.querySelector<HTMLElement>("input:not(:disabled, [type=hidden]), [role=group][tabindex]")
        ?.focus();
    }
  });
  return () => cancelAnimationFrame(frame);
}

type StepState = ReturnType<typeof stepStateOf>;

/** A numbered step: open with its fields, folded into its answer, or still to come. */
function StepSection(props: {
  number: number;
  step: BookingStep;
  state: StepState;
  answer: string;
  last: boolean;
  onEdit: () => void;
  /** Its fields, drawn while it is open. */
  children: ReactNode;
}) {
  const current = props.state === "current";
  return (
    <section aria-label={stepTitles[props.step]} className="flex gap-3">
      <StepMark number={props.number} state={props.state} last={props.last} />
      <div className={cn("flex min-w-0 flex-1 flex-col gap-3", !props.last && "pb-5")}>
        {/* An open step's fields name it, but for the confirmation's. */}
        {(!current || props.step === "confirm") && <StepHeading {...props} />}
        {current && (
          <div ref={focusFirst}>
            <FormGrid pairs>{props.children}</FormGrid>
          </div>
        )}
      </div>
    </section>
  );
}

const markStyles: Record<StepState, string> = {
  answered: cn("border", alertTones.success.surface, alertTones.success.icons),
  current: "border-primary border-2",
  ahead: "text-muted-foreground border",
};

/** The step's number, or a check once answered, and the line to the next one. */
function StepMark(props: { number: number; state: StepState; last: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <span
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium",
          markStyles[props.state],
        )}
      >
        {props.state === "answered" ? <CheckIcon className="size-3.5" aria-hidden /> : props.number}
      </span>
      {!props.last && <span className="bg-border mt-1 w-px flex-1" />}
    </div>
  );
}

function StepHeading(props: {
  step: BookingStep;
  state: StepState;
  answer: string;
  onEdit: () => void;
}) {
  const title = stepTitles[props.step];
  const answered = props.state === "answered";
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <div className="flex min-w-0 flex-col">
        <p
          className={cn("text-sm font-medium", props.state === "ahead" && "text-muted-foreground")}
        >
          {title}
        </p>
        {answered && <p className="text-muted-foreground truncate text-sm">{props.answer}</p>}
      </div>
      {answered && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Editar ${title}`}
          onClick={props.onEdit}
        >
          <PencilIcon data-icon="inline-start" aria-hidden />
          Editar
        </Button>
      )}
    </div>
  );
}
