import type { Connection, WhatsappChannel } from "@underthing/contract";
import { and, eq } from "drizzle-orm";
import type { ConnectionChange, RefusedToken } from "#/lib/channel-events.ts";
import { errorClass, log } from "#/lib/log.ts";

import { signupCompletionSchema } from "#/lib/whatsapp.ts";
import type { SignupCompletion } from "#/lib/whatsapp.ts";

import { recordAudit } from "#/organization/audit.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { olderThanApplied, recordApplied } from "#/organization/event-times.ts";
import type { Acting } from "#/organization/members.ts";
import { notifyAdmins } from "#/organization/notifications.ts";
import { organization } from "#/organization/schema.ts";
import type {
  ChannelCustomer,
  HeldConnection,
  MissingSetting,
} from "#/organization/whatsapp-cloud.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import {
  activeHold,
  endHold,
  forgetOtherRestrictions,
  waitingCount,
} from "#/organization/whatsapp-limits.ts";

// The organization's WhatsApp number, connected through Meta's Embedded
// Signup v4 (ADR-0010 § A new number, owned by the practice), which
// underthing's channel finishes (ADR-0019): the popup returns a code, and the
// channel exchanges it, registers the number, subscribes its app to the
// account and keeps the token. The object keeps a copy of the connection the
// channel answered, which says whether the number sends without a call.
// Who may call each is the object's concern: an admin.

type ConnectionRow = typeof whatsappConnection.$inferSelect;

const connectionId = 1;

export function organizationIdIn(database: Database): string | null {
  return database.select({ id: organization.id }).from(organization).get()?.id ?? null;
}

/**
 * Meta refused the token of the connection `refused` names: when it is still
 * the object's, connected or failed already by the channel's answer to a call
 * (which gives no words), the connection shows as failed with Meta's words
 * until an admin connects again. One the object no longer has changes nothing.
 */
function failRefusedConnection(tx: Writer, refused: RefusedToken) {
  tx.update(whatsappConnection)
    .set({ state: "failed", failureReason: refused.message })
    .where(
      and(
        inList(whatsappConnection.state, ["connected", "failed"]),
        eq(whatsappConnection.phoneNumberId, refused.phoneNumberId),
        eq(whatsappConnection.connectedAt, refused.connectedAt),
      ),
    )
    .run();
}

/** Meta's word for a coexistence number that left the platform, kept as why it left. */
const offboarded = "ACCOUNT_OFFBOARDED";

/** Kept as why the number left when Meta gave no word for a removal. */
const partnerRemoved = "PARTNER_REMOVED";

/**
 * Whether a disconnected connection left the channel on its own, which keeps
 * Meta's word for why, rather than by an admin's disconnection, which keeps none.
 */
function leftOnItsOwn(row: Pick<ConnectionRow, "state" | "failureReason">) {
  return row.state === "disconnected" && row.failureReason !== null;
}

/**
 * Whether the channel may have offboarded the number while the object knew it
 * only as failed: a send the channel answered `connectionFailed` keeps no
 * reason, and the channel answers so for a failed or an offboarded connection.
 */
function failedUnexplained(row: ConnectionRow) {
  return row.state === "failed" && row.failureReason === null;
}

/** The connection the channel can offboard, as the channel does: a coexistence one still sending. */
function offboardable(row: ConnectionRow) {
  return row.mode === "coexistence" && (row.state === "connected" || failedUnexplained(row));
}

/** The connection a reconnection brings back, as the channel does: only an offboarded one. */
function reconnectable(row: ConnectionRow) {
  return (
    (row.state === "disconnected" && row.failureReason === offboarded) ||
    (row.mode === "coexistence" && failedUnexplained(row))
  );
}

/** What `change` makes of `row`, or `null` when the channel would leave its connection as it is. */
function changed(row: ConnectionRow, change: ConnectionChange) {
  if (change.kind === "accountReconnected") {
    return reconnectable(row) ? { state: "connected" as const, failureReason: null } : null;
  }
  // An admin's disconnection is final: what Meta says after it changes nothing.
  if (row.state === "disconnected" && !leftOnItsOwn(row)) {
    return null;
  }
  if (change.kind === "accountOffboarded") {
    return offboardable(row) ? { state: "disconnected" as const, failureReason: offboarded } : null;
  }
  return { state: "disconnected" as const, failureReason: change.reason ?? partnerRemoved };
}

/**
 * The number left the channel or came back to it (ADR-0020 § Connecting and
 * disconnecting), as the channel applies the same events: a removal
 * disconnects the connection, failed or not, keeping Meta's word for why; an
 * offboarding disconnects only a coexistence one still sending; a
 * reconnection undoes only an offboarding. The admins are told once when the
 * number leaves, and again only when an offboarded one is removed, which it
 * no longer comes back from on its own. A number the practice or Meta removed
 * is connected again by signup. The channel delivers no event of an earlier
 * connection; one older than the newest applied is dropped, and one that
 * changes nothing does not count as applied. Says whether it changed the row.
 */
function storeConnectionChange(tx: Writer, change: ConnectionChange) {
  const row = tx.select().from(whatsappConnection).get();
  if (!row || olderThanApplied(tx, "connection", change.at)) {
    return false;
  }
  const after = changed(row, change);
  if (!after || (after.state === row.state && after.failureReason === row.failureReason)) {
    return false;
  }
  recordApplied(tx, "connection", change.at);
  tx.update(whatsappConnection).set(after).run();
  const wasLeft = leftOnItsOwn(row);
  const removedNow = after.failureReason !== null && after.failureReason !== offboarded;
  if (
    after.state === "disconnected" &&
    (!wasLeft || (row.failureReason === offboarded && removedNow))
  ) {
    notifyAdmins(tx, {
      kind: "numberLeft",
      detail: after.failureReason,
      waiting: waitingCount(tx, { until: null }),
    });
  }
  return true;
}

/**
 * The organization's number, over its connection row, the object's copy of the
 * channel's connection: what the object sends from, and connecting or
 * disconnecting it. It lets one connection change run at a time, since a change
 * awaits the channel between its check and its write.
 */
export class WhatsappNumber implements ChannelCustomer {
  readonly #database: Database;
  readonly #channel: WhatsappChannel;
  #changing = false;
  /** The leavings and returns applied since the object started, which no call outlives. */
  #changesApplied = 0;

  constructor(database: Database, channel: WhatsappChannel) {
    this.#database = database;
    this.#channel = channel;
  }

  #row(): ConnectionRow | null {
    return this.#database.select().from(whatsappConnection).get() ?? null;
  }

  customerId() {
    return organizationIdIn(this.#database);
  }

  missingSetting(): MissingSetting | null {
    // While a signup or a disconnection awaits the channel, the channel may already
    // hold the next connection: nothing goes until the copy follows it.
    if (this.#changing) {
      return "notConnected";
    }
    const state = this.#row()?.state;
    if (state === "connected") {
      return null;
    }
    return state === "failed" ? "connectionFailed" : "notConnected";
  }

  businessAccountId() {
    return this.#row()?.businessAccountId ?? null;
  }

  /**
   * The tokens Meta refused and the number's leavings and returns, in one
   * transaction; the changes applied are counted once it commits, so an answer
   * to a call made before them is known to be older. Says whether it brought
   * the number back connected, which tells the admins what the assistant misses (#598).
   */
  storeConnectionEvents(refused: readonly RefusedToken[], changes: readonly ConnectionChange[]) {
    const applied = this.#database.transaction((tx) => {
      for (const one of refused) {
        failRefusedConnection(tx, one);
      }
      return changes.filter((change) => storeConnectionChange(tx, change));
    });
    this.#changesApplied += applied.length;
    return (
      applied.some((change) => change.kind === "accountReconnected") &&
      this.#row()?.state === "connected"
    );
  }

  heldConnection() {
    const row = this.#row();
    return row ? { connectedAt: row.connectedAt, changesApplied: this.#changesApplied } : null;
  }

  notConnectedAtChannel(reason: "notConnected" | "connectionFailed", held: HeldConnection | null) {
    if (held === null) {
      return;
    }
    this.#database.transaction((tx) => {
      // The number left or came back while the call was out: the answer is older.
      if (this.#changesApplied !== held.changesApplied) {
        return;
      }
      tx.update(whatsappConnection)
        .set({ state: reason === "connectionFailed" ? "failed" : "disconnected" })
        // The connection the call went out with: one stored meanwhile is newer than the answer.
        .where(
          and(
            eq(whatsappConnection.state, "connected"),
            eq(whatsappConnection.connectedAt, held.connectedAt),
          ),
        )
        .run();
    });
  }

  /** What the settings show of the connection. */
  read() {
    const row = this.#row();
    if (!row) {
      return null;
    }
    const { mode, displayNumber, messagingLimit, state, failureReason, updatedAt } = row;
    return { mode, displayNumber, messagingLimit, state, failureReason, updatedAt };
  }

  /**
   * What the browser launches Embedded Signup with, or `null`, logged, while
   * the channel misses a setting or does not answer.
   */
  async launch() {
    const launch = await this.#channel.signupLaunch().catch((error: unknown) => {
      log.error("whatsapp-connection", "the channel did not answer the signup's launch", {
        error: errorClass(error),
      });
      return null;
    });
    if (!launch) {
      log.warn("whatsapp-connection", "the channel gives no signup launch", {
        setting: "signupNotConfigured",
      });
    }
    return launch;
  }

  /** Whether a connection change is waiting on the channel. */
  get changing() {
    return this.#changing;
  }

  /** Runs one connection change, refusing another while it runs. */
  async #oneAtATime<T>(change: () => Promise<T>) {
    if (this.#changing) {
      return { ok: false, reason: "alreadyChanging" } as const;
    }
    this.#changing = true;
    try {
      return await change();
    } finally {
      this.#changing = false;
    }
  }

  /**
   * Completes Embedded Signup for `input`'s number, as `acting`, through the
   * channel; nothing is stored when it refuses.
   */
  connect(acting: Acting, input: SignupCompletion) {
    return this.#oneAtATime(() => this.#connect(acting, input));
  }

  async #connect(acting: Acting, input: SignupCompletion) {
    const parsed = signupCompletionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, reason: "invalidInput" } as const;
    }
    // A practice changes how its number is used only by disconnecting it first (ADR-0020).
    const row = this.#row();
    if (row?.state === "connected" && row.mode !== parsed.data.mode) {
      return { ok: false, reason: "modeChanges" } as const;
    }
    const organizationId = organizationIdIn(this.#database);
    if (!organizationId || !(await this.launch())) {
      return { ok: false, reason: "signupNotConfigured" } as const;
    }
    // Read before the channel's calls: a hold Meta puts on the new account meanwhile is not this one.
    const heldBefore = activeHold(this.#database, Date.now());
    const finished = await this.#channel
      .finishSignup(organizationId, {
        phoneNumberId: null,
        ...parsed.data,
      })
      .catch((error: unknown) => this.#finishedAnyway(organizationId, parsed.data, error));
    if (!finished.ok) {
      // The browser's finish was malformed: the popup's data, as `invalidInput` says.
      return finished.reason === "invalidFinish"
        ? ({ ok: false, reason: "invalidInput" } as const)
        : finished;
    }
    this.#store(acting, finished.connection, heldBefore);
    return { ok: true } as const;
  }

  /**
   * The signup the channel stored, when its answer was lost on the way back:
   * otherwise the channel would send from a number the object thinks is not
   * connected. Throws `error` again when the channel has no such connection.
   */
  async #finishedAnyway(organizationId: string, asked: SignupCompletion, error: unknown) {
    const before = this.#row()?.connectedAt;
    const connection = await this.#channel.connection(organizationId).catch(() => null);
    // Only a connection made by this signup: not one the number had before, failed or not.
    // A WhatsApp Business app number's finish names only the account.
    if (
      !connection ||
      connection.mode !== asked.mode ||
      connection.businessAccountId !== asked.businessAccountId ||
      ("phoneNumberId" in asked && connection.phoneNumberId !== asked.phoneNumberId) ||
      connection.state !== "connected" ||
      connection.connectedAt === before
    ) {
      throw error;
    }
    return { ok: true, connection } as const;
  }

  #store(acting: Acting, connection: Connection, heldBefore: ReturnType<typeof activeHold>) {
    const previous = this.#row();
    const values = {
      mode: connection.mode,
      businessAccountId: connection.businessAccountId,
      phoneNumberId: connection.phoneNumberId,
      displayNumber: connection.displayNumber,
      messagingLimit: connection.messagingLimit,
      state: connection.state === "connected" ? ("connected" as const) : ("failed" as const),
      failureReason: connection.failureReason,
      connectedAt: connection.connectedAt,
      connectedBy: acting.userId,
    };
    const accountChanged = previous?.businessAccountId !== connection.businessAccountId;
    this.#database.transaction((tx) => {
      tx.insert(whatsappConnection)
        .values({ id: connectionId, ...values })
        .onConflictDoUpdate({ target: whatsappConnection.id, set: values })
        .run();
      if (previous && accountChanged) {
        forgetOtherRestrictions(tx);
      }
      if (heldBefore && accountChanged) {
        endHold(tx, heldBefore);
      }
      recordAudit(tx, acting.userId, {
        action: previous ? "update" : "create",
        entityType: "whatsappConnection",
        entityId: connection.phoneNumberId,
        patientId: null,
        before: previous && { phoneNumberId: previous.phoneNumberId, state: previous.state },
        after: {
          phoneNumberId: connection.phoneNumberId,
          businessAccountId: connection.businessAccountId,
          state: values.state,
        },
      });
    });
  }

  /**
   * Disconnects the number, as `acting`: the channel forgets the connection and
   * its token, so the number's events reach no one until a number connects
   * again. The channel keeps its PIN, which registering the number again needs.
   */
  disconnect(acting: Acting) {
    return this.#oneAtATime(() => this.#disconnect(acting));
  }

  async #disconnect(acting: Acting) {
    const row = this.#row();
    const organizationId = organizationIdIn(this.#database);
    // One that left on its own is still the channel's: the admin can have it forget it.
    if (!row || (row.state === "disconnected" && !leftOnItsOwn(row)) || !organizationId) {
      return { ok: false, reason: "notConnected" } as const;
    }
    await this.#channel.disconnect(organizationId);
    this.#database.transaction((tx) => {
      tx.update(whatsappConnection).set({ state: "disconnected", failureReason: null }).run();
      recordAudit(tx, acting.userId, {
        action: "update",
        entityType: "whatsappConnection",
        entityId: row.phoneNumberId,
        patientId: null,
        before: { phoneNumberId: row.phoneNumberId, state: row.state },
        after: { phoneNumberId: row.phoneNumberId, state: "disconnected" },
      });
    });
    return { ok: true } as const;
  }
}
