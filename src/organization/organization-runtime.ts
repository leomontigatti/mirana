import { DurableObject } from "cloudflare:workers";

import { errorClass, log } from "#/lib/log.ts";
import { whatsappSwitchedOn } from "#/lib/whatsapp-switch.ts";
import { whatsappOn } from "#/organization/whatsapp-switch.ts";
import { fakeModel, fakesModel } from "#/dev/fake-model.ts";
import { accountsFor } from "#/organization/accounts.ts";
import { assistantTurnsJob } from "#/organization/assistant.ts";
import { assistantSetupJob } from "#/organization/assistant-readiness.ts";
import { conversationReturnsJob } from "#/organization/conversation-holds.ts";
import { handoffRemindersJob } from "#/organization/handoff-countdown.ts";
import { lateRepliesJob } from "#/organization/late-replies.ts";
import { assistantModelFor } from "#/organization/assistant-model.ts";
import type { AssistantModel } from "#/organization/assistant-model.ts";
import type { Accounts } from "#/organization/accounts.ts";
import { migrateDatabase, openDatabase } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import { organizationCipher } from "#/organization/encryption.ts";
import { LiveChannel } from "#/organization/live-channel.ts";
import type { OrganizationCipher } from "#/organization/encryption.ts";
import { whatsappCloudFor } from "#/organization/whatsapp-cloud.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import type { Job, JobServices } from "#/organization/jobs.ts";
import { optOutRemindersJob } from "#/organization/opt-out-holds.ts";
import { outboxJob } from "#/organization/outbox.ts";
import { rejectedWebhookEventsJob } from "#/organization/rejected-webhook-events.ts";
import { authorize } from "#/organization/members.ts";
import type { Acting, Caller, Refusal, Requirement } from "#/organization/members.ts";
import type { EmailsInFlight } from "#/organization/staff.ts";
import { transcriberFor } from "#/organization/transcription.ts";
import type { Transcriber } from "#/organization/transcription.ts";
import { channelFor } from "#/organization/whatsapp-channel.ts";
import { WhatsappNumber } from "#/organization/whatsapp-connection.ts";

/**
 * The object's jobs, in the order the alarm runs them. A new job is one entry
 * here; a reorder is a deliberate change of one line.
 */
const jobs: readonly Job[] = [
  // What is already due to patients goes first: the queued messages, then the
  // late replies the patient answered (or their writers told they did not go).
  outboxJob,
  lateRepliesJob,
  // Before the turns, so a conversation whose hold ended has its turn in this alarm.
  conversationReturnsJob,
  assistantTurnsJob,
  // After the turns, which can open handoffs and hold patients for an opt-out.
  handoffRemindersJob,
  optOutRemindersJob,
  assistantSetupJob,
  rejectedWebhookEventsJob,
];

/**
 * The jobs that send to a patient: none runs while the deployment has WhatsApp
 * off, so a message queued before it was switched off stays queued, and no
 * assistant answers a number Meta still delivers to.
 */
const toPatients: readonly Job[] = [outboxJob, lateRepliesJob, assistantTurnsJob];

/** The jobs of a deployment with WhatsApp on or off. */
function jobsWith(whatsappOn: boolean) {
  return whatsappOn ? jobs : jobs.filter((job) => !toPatients.includes(job));
}

/** The least the alarm waits after a job threw. */
const afterFailureMs = 60_000;

/** How soon the alarm looks again when it fired while the number was changing. */
const changingRetryMs = 60_000;

/**
 * What the organization's object runs on, under its RPC methods
 * (`organization.ts`): its SQLite storage, migrated before any call; the
 * services it reaches; and its one alarm (ADR-0008 § Jobs are Durable Object
 * alarms), set to the earliest item any of `jobs` has due. The alarm is set
 * when the object starts, after each alarm, and after any call that opened a
 * transaction (`armingOnWrite`), so no method chooses whether to set it.
 */
export abstract class OrganizationRuntime extends DurableObject {
  protected readonly database: Database;
  /** The users staff sign in as (`src/organization/accounts.ts`). */
  protected readonly accounts: Accounts;
  /** The emails whose user a call is creating right now (`src/organization/staff.ts`). */
  protected readonly emailsInFlight: EmailsInFlight = new Set();
  /** WhatsApp, through underthing's channel (`src/organization/whatsapp-cloud.ts`), as the organization's connected number. */
  protected readonly whatsapp: WhatsappCloud;
  /** The organization's number, connected through Embedded Signup (`src/organization/whatsapp-connection.ts`). */
  protected readonly number: WhatsappNumber;
  /** Until when the alarm waits after its last run failed, whoever sets it meanwhile; 0 after one that did not. */
  #failedUntil = 0;
  /** How many transactions the object has opened: a call that changed it wrote. */
  #transactionsOpened = 0;
  /** The members' WebSockets, and the topics the object's writes changed (`src/organization/live-channel.ts`). */
  readonly #live: LiveChannel;
  /** The patient assistant's model (`src/organization/assistant-model.ts`). */
  protected readonly assistant: AssistantModel;
  /** What transcribes patients' voice notes (`src/organization/transcription.ts`). */
  protected readonly transcriber: Transcriber;
  /** The jobs the alarm runs, by whether the deployment has WhatsApp on. */
  readonly #jobs: readonly Job[];
  /** The organization's cipher (`src/organization/encryption.ts`), or `null` while the Worker has no key. */
  protected readonly cipher: (organizationId: string) => Promise<OrganizationCipher | null>;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.database = openDatabase(ctx.storage, {
      opened: () => this.#transactionsOpened++,
      committed: (tables) => this.#live.record(tables),
    });
    this.#live = new LiveChannel(ctx, this.database);
    this.accounts = accountsFor(env);
    this.assistant = fakesModel(env) ? fakeModel : assistantModelFor(env);
    this.transcriber = transcriberFor(env);
    this.#jobs = jobsWith(whatsappSwitchedOn(env));
    this.cipher = (organizationId) =>
      organizationCipher(env.ORGANIZATION_ENCRYPTION_KEY, organizationId);
    const channel = channelFor(env);
    this.number = new WhatsappNumber(this.database, channel);
    this.whatsapp = whatsappCloudFor(channel, this.number);
    void ctx.blockConcurrencyWhile(async () => {
      await migrateDatabase(this.database);
      await this.#armAlarm();
    });
  }

  /** A member's browser opening its live channel; the Worker's step in front of it set the member (`src/server/live-socket.ts`). */
  override fetch(request: Request): Response {
    return this.#live.accept(request);
  }

  /** Hibernated sockets deliver messages here; the channel only sends, so a message is refused. */
  override webSocketMessage(socket: WebSocket) {
    socket.close(1003, "this channel only sends");
  }

  /**
   * Authorizes `caller` against the member table for `requirement`, then runs
   * `work` as them, then sets the alarm if it wrote: every RPC method that
   * takes a caller goes through here.
   */
  protected async as<T>(
    caller: Caller,
    requirement: Requirement,
    work: (acting: Acting) => T,
  ): Promise<Awaited<T> | { ok: false; reason: Refusal }> {
    const authorized = authorize(this.database, caller, requirement);
    return authorized.ok ? this.armingOnWrite(() => work(authorized.acting)) : authorized;
  }

  /**
   * `as`, for a method that shows a patient's WhatsApp or writes to them:
   * refused as `forbidden` while the deployment has WhatsApp off.
   */
  protected async asOnWhatsapp<T>(
    caller: Caller,
    requirement: Requirement,
    work: (acting: Acting) => T,
  ): Promise<Awaited<T> | { ok: false; reason: Refusal }> {
    return whatsappOn() ? this.as(caller, requirement, work) : { ok: false, reason: "forbidden" };
  }

  /**
   * Runs every job, in the order of `jobs`, then sets the alarm for the next
   * item. A job that throws keeps none after it from running nor the alarm
   * from being set, and the alarm then fails as the first did, so the
   * platform retries it; its own alarm waits at least `afterFailureMs`, so an
   * item that throws each time it runs does not run again at once.
   */
  override async alarm() {
    const failures = await this.#runJobs();
    this.#failedUntil = failures.length > 0 ? Date.now() + afterFailureMs : 0;
    await this.#armAlarm();
    this.#live.send();
    if (failures.length > 0) {
      throw failures[0];
    }
  }

  /** Runs every job, each whatever the ones before it did; returns what those that threw threw. */
  async #runJobs() {
    const services = this.#jobServices();
    const failures: unknown[] = [];
    for (const job of this.#jobs) {
      try {
        await job.run(this.database, services);
      } catch (error) {
        log.error("organization-alarm", "a job failed", {
          job: job.name,
          error: errorClass(error),
        });
        failures.push(error);
      }
    }
    return failures;
  }

  /**
   * Sets the alarm to the earliest due item, no earlier than `#failedUntil`, or
   * clears it when nothing waits on time. While the number changes nothing is
   * due, and a change that fails writes nothing that would set the alarm
   * again: it stays as it was, or, when it just fired, looks again shortly
   * (the platform reads no alarm inside the handler of the one that fired).
   */
  async #armAlarm() {
    if (this.number.changing) {
      if ((await this.ctx.storage.getAlarm()) === null) {
        await this.ctx.storage.setAlarm(Date.now() + changingRetryMs);
      }
      return;
    }
    const services = this.#jobServices();
    const due = this.#jobs.flatMap((job) => job.nextDue(this.database, services) ?? []);
    const next = due.length > 0 ? Math.max(Math.min(...due), this.#failedUntil) : null;
    if (next === null) {
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.ctx.storage.setAlarm(next);
    }
  }

  #jobServices(): JobServices {
    return { whatsapp: this.whatsapp, assistant: this.assistant, transcriber: this.transcriber };
  }

  /**
   * Runs `work`, then sets the alarm if it opened a transaction, even one
   * rolled back or followed by a throw. Read as a count before and after, so
   * a call that only read is not taken for one that wrote while it waited on
   * the accounts or Meta: at most, a read waiting on one arms after another's write.
   */
  protected async armingOnWrite<T>(work: () => T): Promise<Awaited<T>> {
    const before = this.#transactionsOpened;
    try {
      return await work();
    } finally {
      if (this.#transactionsOpened !== before) {
        await this.#armAlarm();
      }
      this.#live.send();
    }
  }
}
