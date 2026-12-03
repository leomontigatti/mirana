import { eq, getTableName } from "drizzle-orm";
import * as z from "zod";

import { liveMessage } from "#/lib/live-updates.ts";
import type { LiveTopic } from "#/lib/live-updates.ts";

import type { Database } from "#/organization/database.ts";
import { topicsOf } from "#/organization/live-topics.ts";
import { authorize } from "#/organization/members.ts";
import { member } from "#/organization/schema.ts";

/**
 * The header that carries the member's user id from the Worker, which verified
 * the session, to the object. Only the Worker reaches the object, and it sets
 * the header itself (`src/server/live-socket.ts`).
 */
export const liveCallerHeader = "x-underthing-live-user";

/** The close code of a socket whose member was deactivated, must change their password, or whose roles changed. */
export const accessChangedCode = 4403;

const attachmentSchema = z.object({ userId: z.string(), roles: z.string() });

function rolesKey(roles: readonly string[]) {
  return [...roles].sort().join(",");
}

/**
 * The organization's live channel (docs/adr/0016-live-updates-by-signal.md): the
 * WebSockets its members' browsers hold, which hibernate between messages, and
 * the topics a call changed, sent once the call's work has returned. A signal
 * names a topic and never data; each browser reads its own view again through
 * the server functions, which authorize as they always do.
 */
export class LiveChannel {
  readonly #ctx: DurableObjectState;
  readonly #database: Database;
  readonly #changed = new Set<LiveTopic>();
  #membersChanged = false;

  constructor(ctx: DurableObjectState, database: Database) {
    this.#ctx = ctx;
    this.#database = database;
  }

  /** Notes what a committed transaction that wrote the tables named `tables` changed, to send when the call returns. */
  record(tables: ReadonlySet<string>) {
    for (const topic of topicsOf(tables)) {
      this.#changed.add(topic);
    }
    this.#membersChanged ||= tables.has(getTableName(member));
  }

  /**
   * Accepts a member's socket: a request with no active member behind it, or
   * one who must change their password, gets none. The member is checked
   * against the member table as a server function checks them.
   */
  accept(request: Request): Response {
    if (request.headers.get("upgrade") !== "websocket") {
      return new Response(null, { status: 426 });
    }
    const userId = request.headers.get(liveCallerHeader);
    const authorized = userId ? authorize(this.#database, { userId }, "any") : null;
    if (!authorized?.ok) {
      return new Response(null, { status: 401 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.#ctx.acceptWebSocket(server);
    server.serializeAttachment({
      userId: authorized.acting.userId,
      roles: rolesKey(authorized.acting.roles),
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Sends the topics recorded since the last send to every open socket, after closing those whose member's access changed. */
  send() {
    if (this.#membersChanged) {
      this.#membersChanged = false;
      this.#closeAccessChanged();
    }
    if (this.#changed.size === 0) {
      return;
    }
    const message = liveMessage([...this.#changed]);
    this.#changed.clear();
    for (const socket of this.#ctx.getWebSockets()) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(message);
      }
    }
  }

  #closeAccessChanged() {
    for (const socket of this.#ctx.getWebSockets()) {
      const held = attachmentSchema.safeParse(socket.deserializeAttachment());
      const row = held.success
        ? this.#database
            .select({
              roles: member.roles,
              active: member.active,
              mustChangePassword: member.mustChangePassword,
            })
            .from(member)
            .where(eq(member.userId, held.data.userId))
            .get()
        : undefined;
      if (
        !held.success ||
        !row?.active ||
        row.mustChangePassword ||
        rolesKey(row.roles) !== held.data.roles
      ) {
        socket.close(accessChangedCode, "access changed");
      }
    }
  }
}
