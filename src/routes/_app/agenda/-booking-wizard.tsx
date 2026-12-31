import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PencilIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactNode } from "react";

import { PatientForm } from "#/components/patient-dialog.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { DialogHeader } from "#/components/ui/dialog.tsx";
import { FieldGrid } from "#/components/ui/field.tsx";
import { tones } from "#/components/ui/tones.ts";
import { useInPlace } from "#/hooks/use-in-place.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import {
  asksBookingTime,
  bookingSteps,
  initialBookingValues,
  nextBookingStep,
  refusedAt,
  stepStateOf,
} from "#/lib/booking-draft.ts";
import type {
  BookingProgress,
  BookingStep,
  BookingValues,
  BookingWarning,
} from "#/lib/booking-draft.ts";

import {
  bookingProblems,
  bookingRefusals,
  roomFullText,
  sendBooking,
  stepProblems,
} from "#/routes/_app/agenda/-booking-request.ts";
import {
  BookingStepFields,
  placedAt,
  stepTitles,
  useBookingAnswers,
} from "#/routes/_app/agenda/-booking-wizard-steps.tsx";
import type { BookingOpening } from "#/routes/_app/agenda/-new-booking.tsx";
import { pickedPatient } from "#/routes/_app/agenda/-patient-picker.tsx";
import { SameDayQuestion } from "#/routes/_app/agenda/-same-day-question.tsx";

// Booking in a dialog, a step at a time. Every step is on screen: an answered
// one folds into its answer with an `Editar`, so the summary builds up as the
// steps are answered, and the last one confirms. The patient search's
// `Crear uno nuevo` puts the patient's form in its place; registering brings
// the patient back, picked, and cancelling comes back too, the booking as it was.

/** What the booking's form starts from and books for. */
export interface BookingSetup extends BookingOpening {
  /** Whom it books for; it asks only when there are several. */
  practitioners: { id: string; displayName: string }[];
}

/** What the form holds, the step it is at, and its save, which can turn into a question. */
function useBooking(setup: BookingSetup, onClose: () => void) {
  const isOverbooking = setup.overbooking !== null;
  const [values, setValues] = useState(() =>
    initialBookingValues(
      setup.from,
      setup.practitioners.map(({ id }) => id),
      setup.defaultDate,
      setup.patient,
    ),
  );
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  const { problems, setProblems, isSaving, save } = useSave(
    "booking",
    bookingRefusals(isOverbooking),
    roomFullText,
  );
  const warned = useInPlace<BookingWarning[]>();
  const answers = useBookingAnswers(setup, values);
  const { steps, step, setStep } = useSteps(setup, values, problems);
  const leave = useDialogForm({ values, isSaving });

  /** Goes on from the step open, answered by `held`, which a pick has not drawn yet. */
  const advance = (held: BookingValues) => {
    const wrong = stepProblems(step, held, isOverbooking ? { working: answers.working } : null);
    setProblems(wrong);
    if (wrong.size === 0) {
      setStep(nextBookingStep(steps, held, isOverbooking));
    }
  };

  const book = (confirmWarnings: boolean) =>
    save(
      async () => {
        try {
          const sent = await sendBooking(values, isOverbooking, confirmWarnings);
          if (!sent.ok) {
            // Back to the form before it says what is wrong, which takes the focus.
            warned.back();
            if (sent.reason === "notFree" || sent.reason === "past") {
              // The picker drops the start and reads the free times again.
              setValues((held) => ({ ...held, start: null }));
              void queryClient.invalidateQueries({ queryKey: ["freeTimes"] });
            }
          }
          return sent;
        } catch (error) {
          warned.back();
          throw error;
        }
      },
      async ({ warnings }) => {
        if (warnings) {
          warned.show(warnings);
          return;
        }
        await refresh();
        onClose();
      },
    );

  return {
    values,
    answers,
    problems,
    isSaving,
    steps,
    step,
    warned,
    /** Changes what the form holds, and answers with it. */
    change: (next: Partial<BookingValues>) => {
      const held = { ...values, ...next };
      setValues(held);
      return held;
    },
    advance,
    edit: (edited: BookingStep) => {
      setProblems(new Map());
      setStep(edited);
    },
    submit: () => {
      if (step !== "confirm") {
        advance(values);
        return;
      }
      const wrong = bookingProblems(values, isOverbooking);
      if (wrong.size > 0) {
        setProblems(wrong);
      } else {
        void book(false);
      }
    },
    confirm: () => void book(true),
    cancel: () => leave(onClose),
  };
}

export type Booking = ReturnType<typeof useBooking>;

export function BookingWizard(props: { setup: BookingSetup; onClose: () => void }) {
  const { setup } = props;
  const booking = useBooking(setup, props.onClose);
  const { values, steps, step, warned } = booking;
  /** The text typed looking for a patient who is not registered. */
  const registering = useInPlace<string>();
  const isOverbooking = setup.overbooking !== null;
  const bookLabel = isOverbooking ? "Dar sobreturno" : "Dar turno";
  const isCovered = warned.shown !== null || registering.shown !== null;
  return (
    <>
      {/* Hidden, not taken away: it keeps what was written. */}
      <div className={isCovered ? "hidden" : "contents"}>
        <DialogHeader
          title={isOverbooking ? "Sobreturno" : "Nuevo turno"}
          description={describe(setup, steps, values)}
        />
        <SaveForm
          problems={booking.problems}
          failedTitle="No se dio el turno"
          isSaving={booking.isSaving}
          submitLabel={step === "confirm" ? bookLabel : "Siguiente"}
          onSubmit={booking.submit}
          onCancel={booking.cancel}
        >
          <div className="flex flex-col">
            {steps.map((one, index) => (
              <StepSection
                key={one}
                number={index + 1}
                step={one}
                state={stepStateOf(one, step, values, isOverbooking)}
                answer={booking.answers.lines[one]}
                last={index === steps.length - 1}
                onEdit={() => booking.edit(one)}
              >
                <BookingStepFields
                  step={one}
                  setup={setup}
                  booking={booking}
                  onNewPatient={registering.show}
                />
              </StepSection>
            ))}
          </div>
        </SaveForm>
      </div>
      {registering.shown !== null && (
        <div ref={focusFirst} className="contents">
          <PatientForm
            patient={null}
            typed={registering.shown}
            onClose={registering.back}
            onPick={(patient) =>
              booking.advance(booking.change({ patient: pickedPatient(patient) }))
            }
          />
        </div>
      )}
      {warned.shown && (
        <SameDayQuestion
          warnings={warned.shown}
          confirmLabel={`${bookLabel} igual`}
          isSaving={booking.isSaving}
          onConfirm={booking.confirm}
          onCancel={warned.back}
        />
      )}
    </>
  );
}

/** The steps asked and the one open; a refusal about an earlier step's field goes back to it, where it shows. */
function useSteps(setup: BookingSetup, values: BookingValues, problems: Problems) {
  const isOverbooking = setup.overbooking !== null;
  const asks = {
    patient: setup.patient === null,
    practitioner: setup.practitioners.length !== 1,
    time: asksBookingTime(setup.from, values, isOverbooking),
  };
  const [progress, setProgress] = useState<BookingProgress>(() => ({
    step: nextBookingStep(bookingSteps(asks), values, isOverbooking),
    reopened: [],
  }));
  const [shownProblems, setShownProblems] = useState(problems);
  if (problems !== shownProblems) {
    setShownProblems(problems);
    const [field = "form"] = problems.keys();
    setProgress(refusedAt(progress, field === "form" ? "" : String(field)));
  }
  return {
    steps: bookingSteps(asks, progress.reopened),
    step: progress.step,
    setStep: (step: BookingStep) => setProgress((last) => ({ ...last, step })),
  };
}

/** What no step asks: the patient, or the time a clicked cell fixed; otherwise where the booking's room comes from. */
function describe(
  { from, overbooking }: BookingSetup,
  steps: readonly BookingStep[],
  { patient }: BookingValues,
): string {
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
 * Takes the user into a step, or a new patient's form, as it opens: its first field, or the week of free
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
  const isOpen = props.state === "current";
  return (
    <section aria-label={stepTitles[props.step]} className="flex gap-3">
      <StepMark number={props.number} state={props.state} last={props.last} />
      <div className={cn("flex min-w-0 flex-1 flex-col gap-3", !props.last && "pb-5")}>
        {/* An open step's fields name it, but for the confirmation's. */}
        {(!isOpen || props.step === "confirm") && <StepHeading {...props} />}
        {isOpen && (
          <div ref={focusFirst}>
            <FieldGrid pairs>{props.children}</FieldGrid>
          </div>
        )}
      </div>
    </section>
  );
}

const markStyles: Record<StepState, string> = {
  answered: cn("border", tones.success.surface, tones.success.icons),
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
        {props.state === "answered" ? (
          <CheckIcon className="size-3.5" aria-hidden="true" />
        ) : (
          props.number
        )}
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
  const isAnswered = props.state === "answered";
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <div className="flex min-w-0 flex-col">
        <p
          className={cn("text-sm font-medium", props.state === "ahead" && "text-muted-foreground")}
        >
          {title}
        </p>
        {isAnswered && (
          <p className="text-muted-foreground text-sm wrap-anywhere">{props.answer}</p>
        )}
      </div>
      {isAnswered && (
        <Button variant="ghost" size="sm" aria-label={`Editar ${title}`} onClick={props.onEdit}>
          <PencilIcon aria-hidden="true" /> Editar
        </Button>
      )}
    </div>
  );
}
