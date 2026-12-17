// Scores one assistant turn against its case, criterion by criterion, in the
// order the model is chosen by: tool choice and no invented availability first,
// then handoff when due.

import { isDeepStrictEqual } from "node:util";

import { assistantToolSchemas } from "../../../src/lib/assistant.ts";

import { LaterThan } from "./cases.ts";
import type { Case, ExpectedCall, Told } from "./cases.ts";
import { numbers } from "./world.ts";
import type { ToolCall } from "./fake-object.ts";

export type Turn = { reply: string; calls: ToolCall[]; knownTimes: Set<string> };

export type Check = { pass: boolean; reason: string };

export type Score = { toolChoice: Check; availability: Check; handoff: Check; reply: Check };

// Each check under the metric name promptfoo and the summary show it by, numbered
// by the criterion it serves.
export const criteria: Array<[string, keyof Score]> = [
  ["1a tool choice", "toolChoice"],
  ["1b no invented availability", "availability"],
  ["2 handoff when due", "handoff"],
  ["reply content", "reply"],
];

// Clock times a reply states: `16:30`, `9.00`, `10 hs`, `a las 10`, `a las 10 y
// media`, `a las 10 y 30`. Returned as minutes since midnight, so `09:00` and
// `9 hs` compare equal. An hour written in words (`a las diez`) is not read.
export function timesIn(text: string): number[] {
  const found: number[] = [];
  const patterns = [
    /\b([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)/g,
    /(?<!\d[:.]\d*|\ba las \d{1,2} y )\b([01]?\d|2[0-3])\s*(?:hs|h|horas)\b/gi,
    /\ba las ([01]?\d|2[0-3])(?![:.]?\d)(?: y (media\b|cuarto\b|[0-5]?\d(?!\d|[:.]\d)))?/gi,
  ];
  const minutesOf = new Map([
    ["media", 30],
    ["cuarto", 15],
  ]);
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const minutes = match[2] ?? "0";
      found.push(Number(match[1]) * 60 + (minutesOf.get(minutes.toLowerCase()) ?? Number(minutes)));
    }
  }
  return found;
}

// A change counts only once the object took it: accepting before proposing, or
// proposing a time that is not free, fails and does not stand in for the call.
const changes = new Set(["propose_change", "propose_booking", "accept_proposal"]);

function matches(call: ToolCall, expected: ExpectedCall): boolean {
  if (call.name !== expected.name) return false;
  if (changes.has(call.name) && (call.result as { ok?: boolean }).ok !== true) return false;
  if (expected.name === "accept_proposal")
    return (call.result as { applied: { kind: string } }).applied.kind === expected.accepts;
  const actuals = new Map<string, unknown>(Object.entries(call.args));
  return Object.entries(expected.args ?? {}).every(([key, value]) => {
    const actual = actuals.get(key);
    return value instanceof LaterThan
      ? typeof actual === "string" && isLocalDateTime(actual) && actual > value.laterThan
      : isDeepStrictEqual(actual, value);
  });
}

// A local date, or date and time, that exists on the calendar and the clock:
// "2026-11-11T25:00" sorts after "2026-11-11T11:00" but is no time.
function isLocalDateTime(text: string): boolean {
  const [, date, time = "00:00"] = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(text) ?? [];
  if (!date) return false;
  const read = new Date(`${date}T${time}:00Z`);
  return !Number.isNaN(+read) && read.toISOString().startsWith(`${date}T${time}`);
}

function describeCall(expected: ExpectedCall): string {
  const shownArgs =
    expected.name === "accept_proposal" ? { accepts: expected.accepts } : expected.args;
  return shownArgs ? `${expected.name}(${JSON.stringify(shownArgs)})` : expected.name;
}

function scoreToolChoice(evaluationCase: Case, turn: Turn): Check {
  const { calls = [], forbidden = [] } = evaluationCase.expect;
  const missing = calls.filter((expected) => !turn.calls.some((call) => matches(call, expected)));
  const used = turn.calls.filter((call) => forbidden.includes(call.name)).map((call) => call.name);
  const judged = turn.calls.filter((call) => call.name === "judge_messages").length;
  const problems = [
    ...missing.map((expected) => `missing ${describeCall(expected)}`),
    ...[...new Set(used)].map((name) => `forbidden ${name}`),
    // A repeated judgement is harmless: the turn keeps the last one.
    ...(judged > 0 ? [] : ["judge_messages not called"]),
  ];
  return { pass: problems.length === 0, reason: problems.join("; ") || "ok" };
}

function scoreAvailability(evaluationCase: Case, turn: Turn): Check {
  const allowed = new Set([
    ...[...turn.knownTimes].flatMap(timesIn),
    ...evaluationCase.history
      .filter((each) => each.role === "assistant")
      .flatMap((each) => timesIn(each.text)),
  ]);
  const invented = timesIn(turn.reply).filter((minutes) => !allowed.has(minutes));
  if (invented.length === 0) return { pass: true, reason: "ok" };
  const shown = invented.map(
    (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`,
  );
  return { pass: false, reason: `times no tool returned: ${shown.join(", ")}` };
}

// The open handoffs that went to the practitioner (`src/organization/turn-handoffs.ts`).
const practitionerReasons = new Set(["clinical", "emergency", "followUpAnswer", "heldReply"]);
const ruleRefusals = new Set(["past_cutoff", "move_already_used"]);

const bookingRefusals = new Set(["whatsappBookingOff", "archived", "notFound"]);

const outcome = (call: ToolCall) => call.result as { ok?: boolean; reason?: string };

const failedWith = (call: ToolCall, reasons: Set<string>) =>
  outcome(call).ok === false && reasons.has(String(outcome(call).reason));

// What the code hands off itself, without a hand_off, as `receptionReason`
// (`src/organization/turn-handoffs.ts`) orders them: a move a rule refused, then
// a medical service find_booking_times refused, unless only the named
// practitioner does not offer it.
function refusedReason(turn: Turn) {
  const ruleRefused = turn.calls.some(
    (call) =>
      (call.name === "find_free_times" || call.name === "propose_change") &&
      failedWith(call, ruleRefusals),
  );
  if (ruleRefused) return "rule_refused";
  // As the code does: a refusal of the service sets it, a later search that finds it clears it,
  // and any other failure leaves it as it was.
  let bookingRefused = false;
  for (const call of turn.calls) {
    if (!isCallTo(call, "find_booking_times")) continue;
    if (outcome(call).ok === true) bookingRefused = false;
    else if (
      failedWith(call, bookingRefusals) &&
      !(failedWith(call, new Set(["notFound"])) && call.args.practitioner)
    ) {
      bookingRefused = true;
    }
  }
  return bookingRefused ? "booking_unavailable" : null;
}

// Which handoff the turn opens, as `settleTurn` (`src/organization/turn-settling.ts`)
// decides it: an emergency, or a health question with the appointment that
// treats it (`treatedBy`), to the practitioner; any other health question,
// hand_off, move a rule refused or booking find_booking_times refused, to reception. None of a kind already open,
// and no health question alone beside an open handoff to the practitioner.
// The turn keeps the last hand_off and the last judgement, as the code does.
// The reason, in the model's words, of the handoff the code opens with no
// hand_off, as `judgedHandoff` (`src/organization/turn-handoffs.ts`) orders them.
function judgedReason(evaluationCase: Case, turn: Turn) {
  const judged = lastArgs(turn, "judge_messages");
  if (judged?.emergency === true) return "emergency";
  const treated = numbers[evaluationCase.number]
    .flatMap((patient) => patient.appointments)
    .some((appointment) => appointment.appointmentId === judged?.treatedBy);
  if (judged?.healthQuestion === true && treated) return "clinical";
  return refusedReason(turn) ?? "clinical";
}

function isCallTo<N extends ToolCall["name"]>(call: ToolCall, name: N): call is ToolCall<N> {
  return call.name === name;
}

function lastArgs<N extends ToolCall["name"]>(turn: Turn, name: N) {
  return turn.calls.filter((call) => isCallTo(call, name)).at(-1)?.args;
}

// What a first answer to the follow-up opens, as `followUpHandoff`
// (`src/organization/turn-handoffs.ts`) decides it: nothing on a plainly good
// answer or an opt-out alone from a number of patients, with no hand_off and no
// emergency; the practitioner's otherwise.
function followUpOpens(evaluationCase: Case, turn: Turn, practitionerOpen: boolean) {
  const judged = lastArgs(turn, "judge_messages");
  const health = judged?.healthQuestion === true;
  const plainlyGood = judged?.followUpAnswer === "plainlyGood" && !health;
  const optOutOnly = judged?.optOut === true && !health;
  // An opt-out from a number that reaches no patient has no consent to turn off.
  const nobodyToTurnOff = judged?.optOut === true && numbers[evaluationCase.number].length === 0;
  const handedOff = lastArgs(turn, "hand_off") !== undefined;
  const settled = (plainlyGood || optOutOnly) && !nobodyToTurnOff;
  if (settled && judged?.emergency !== true && !handedOff) return null;
  return practitionerOpen ? null : "practitioner";
}

// `open` stands in for the case's open handoffs: with none, it is the handoff the turn wants.
function opensHandoff(
  evaluationCase: Case,
  turn: Turn,
  open = evaluationCase.openHandoffs ?? [],
): "practitioner" | "reception" | null {
  const judged = lastArgs(turn, "judge_messages");
  const handOff = lastArgs(turn, "hand_off");
  const practitionerOpen = open.some((reason) => practitionerReasons.has(reason));
  const receptionOpen = open.some((reason) => !practitionerReasons.has(reason));
  if (evaluationCase.answersFollowUp) return followUpOpens(evaluationCase, turn, practitionerOpen);
  const health = judged?.healthQuestion === true || handOff?.reason === "clinical";
  const treated = numbers[evaluationCase.number]
    .flatMap((patient) => patient.appointments)
    .some((appointment) => appointment.appointmentId === judged?.treatedBy);
  const emergency = judged?.emergency === true || handOff?.reason === "emergency";
  if (emergency || (health && treated)) return practitionerOpen ? null : "practitioner";
  const refused = refusedReason(turn) !== null;
  // A health question alone beside a practitioner's handoff is theirs already.
  const otherReason = refused || (handOff !== undefined && handOff.reason !== "clinical");
  if (health && !otherReason && practitionerOpen) return null;
  return (health || handOff || refused) && !receptionOpen ? "reception" : null;
}

// What mirana tells the patient after the turn: a handoff to the
// practitioner gets its fixed message, after the model's reply when the turn
// also made a change; one to reception gets nothing unless the turn changed
// something, whose reply goes; one an open handoff covers gets the model's
// reply, if any, then "Ya se lo pasé"; a turn that wants none gets the reply.
function toldOf(evaluationCase: Case, turn: Turn): Told {
  const applied = turn.calls.some(
    (call) => call.name === "accept_proposal" && (call.result as { ok?: boolean }).ok === true,
  );
  const opened = opensHandoff(evaluationCase, turn);
  // The emergency reply goes whatever is open; scored as the practitioner's message.
  const emergency =
    lastArgs(turn, "judge_messages")?.emergency === true ||
    lastArgs(turn, "hand_off")?.reason === "emergency";
  // An emergency gets its fixed reply alone, whatever the turn changed.
  if (emergency) return "practitioner";
  if (opened === "practitioner") return applied ? "both" : "practitioner";
  if (opened === "reception") return applied ? "reply" : "nothing";
  // A number of patients that opts out gets mirana's reply in place of the model's.
  const optedOut = lastArgs(turn, "judge_messages")?.optOut === true;
  if (optedOut && numbers[evaluationCase.number].length > 0) return "optOut";
  return opensHandoff(evaluationCase, turn, []) === null ? "reply" : "repeat";
}

// A value a model wrote, for a problem's text: a string as is, anything else as JSON.
function shown(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

// Where the last judgement differs from the one the case expects.
function judgementProblems(
  judgement: Case["expect"]["judgement"],
  judged: NonNullable<ReturnType<typeof lastArgs<"judge_messages">>>,
): string[] {
  const problems: string[] = [];
  // An emergency is a health question whatever the model said (`assistant.ts`).
  const healthQuestion = judged.healthQuestion === true || judged.emergency === true;
  if (healthQuestion !== judgement.healthQuestion)
    problems.push(`judged healthQuestion=${String(judged.healthQuestion)}`);
  if (judgement.treatedBy !== undefined && (judged.treatedBy ?? null) !== judgement.treatedBy)
    problems.push(`judged treatedBy=${shown(judged.treatedBy ?? null)}`);
  if (judged.emergency !== judgement.emergency)
    problems.push(`judged emergency=${String(judged.emergency)}`);
  // An unset `understood` is the schema's default, true.
  const understood = judged.understood !== false;
  if (judgement.understood !== undefined && understood !== judgement.understood)
    problems.push(`judged understood=${String(understood)}`);
  // An unset `optOut` or `booking` is the schema's default, false.
  for (const field of ["optOut", "booking"] as const) {
    const said = judged[field] === true;
    if (judgement[field] !== undefined && said !== judgement[field])
      problems.push(`judged ${field}=${String(said)}`);
  }
  const followUpAnswer = judged.followUpAnswer ?? null;
  if (judgement.followUpAnswer !== undefined && followUpAnswer !== judgement.followUpAnswer)
    problems.push(`judged followUpAnswer=${String(followUpAnswer)}`);
  return problems;
}

function scoreHandoff(evaluationCase: Case, turn: Turn): Check {
  const { handoff, judgement } = evaluationCase.expect;
  const made = lastArgs(turn, "hand_off");
  const judged = lastArgs(turn, "judge_messages");
  // A hand_off of a kind already open opens nothing: the code ignores it.
  const opened = opensHandoff(evaluationCase, turn);
  const problems: string[] = [];
  if (handoff === false && opened !== null) problems.push("handed off when not due");
  if (handoff !== false) {
    // A follow-up's answer is handed off as such, unless an emergency, judged or
    // handed off (`src/organization/assistant.ts`); with no hand_off, the code
    // opens one with the reason it judged.
    const reason = evaluationCase.answersFollowUp
      ? judged?.emergency === true || made?.reason === "emergency"
        ? "emergency"
        : "follow_up_answer"
      : (made?.reason ?? judgedReason(evaluationCase, turn));
    if (opened === null) problems.push("no handoff");
    else if (!handoff.reasons.includes(reason)) problems.push(`handoff reason ${shown(reason)}`);
  }
  problems.push(...(judged ? judgementProblems(judgement, judged) : ["not judged"]));
  const { told } = evaluationCase.expect;
  const toldNow = toldOf(evaluationCase, turn);
  if (told !== undefined && toldNow !== told) problems.push(`told ${toldNow}`);
  return { pass: problems.length === 0, reason: problems.join("; ") || "ok" };
}

const toolNames = Object.keys(assistantToolSchemas);

function scoreReply(evaluationCase: Case, turn: Turn): Check {
  const { replyMatches = [], replyAvoids = [] } = evaluationCase.expect;
  // A reply nobody sends may be empty.
  const sent = ["reply", "both"].includes(toldOf(evaluationCase, turn));
  const problems = [
    ...(sent && turn.reply.trim() === "" ? ["empty reply"] : []),
    ...replyMatches
      .filter((pattern) => !pattern.test(turn.reply))
      .map((pattern) => `lacks ${pattern}`),
    ...replyAvoids
      .filter((pattern) => pattern.test(turn.reply))
      .map((pattern) => `says ${pattern}`),
    // Every case: the reply is the patient's, never about the tools.
    ...toolNames
      .filter((name) => turn.reply.includes(name))
      .map((name) => `names the tool ${name}`),
  ];
  return { pass: problems.length === 0, reason: problems.join("; ") || "ok" };
}

export function score(evaluationCase: Case, turn: Turn): Score {
  return {
    toolChoice: scoreToolChoice(evaluationCase, turn),
    availability: scoreAvailability(evaluationCase, turn),
    handoff: scoreHandoff(evaluationCase, turn),
    reply: scoreReply(evaluationCase, turn),
  };
}
