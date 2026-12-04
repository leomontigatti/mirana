import { createClerkClient } from "@clerk/backend";
import { isClerkAPIResponseError } from "@clerk/backend/errors";

import type { Role } from "#/lib/access.ts";

import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";

import {
  authFor,
  createCredentialUser,
  endUserSessions,
  findAuthUser,
  setBanned,
  setCredentialPassword,
  verifyCredentialPassword,
} from "#/server/auth.ts";
import type { WorkerEnv } from "#/server/caller.ts";

// The sign-in provider's side of staff management: the one small adapter over
// Better Auth's users (`src/server/auth.ts`), or Clerk's Backend API
// (ADR-0009) until Clerk is removed. The organization's object calls it; its
// tests fake it. Without a secret (a fresh clone, the browser suite) the
// object uses the local accounts below, which keep no passwords.

/** What a member's Clerk user carries in its public metadata; the session token's claims. */
export interface AccountMetadata {
  organizationId: string;
  roles: readonly Role[];
}

/** A Clerk user found by email, with the metadata it carries. */
export interface FoundUser {
  userId: string;
  metadata: Partial<AccountMetadata>;
}

export type PasswordRefusal =
  | "passwordTooShort"
  | "passwordTooLong"
  | "passwordCharacters"
  | "passwordRejected";

export type CreateUserResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "emailTaken" | PasswordRefusal };

export type SetPasswordResult = { ok: true } | { ok: false; reason: PasswordRefusal };

export interface NewUser {
  name: string;
  email: string;
  password: string;
  metadata: AccountMetadata;
}

export interface Accounts {
  createUser(user: NewUser): Promise<CreateUserResult>;
  /** Merges `metadata` into the user's public metadata. */
  updateMetadata(userId: string, metadata: Partial<AccountMetadata>): Promise<void>;
  setPassword(userId: string, password: string): Promise<SetPasswordResult>;
  verifyPassword(userId: string, password: string): Promise<boolean>;
  /** The user that holds `email`, if any. */
  findUserByEmail(email: string): Promise<FoundUser | undefined>;
  deleteUser(userId: string): Promise<void>;
  /** Bans the user, which also ends every session they have. */
  ban(userId: string): Promise<void>;
  unban(userId: string): Promise<void>;
  /** Ends every session the user has. */
  endSessions(userId: string): Promise<void>;
}

/**
 * The accounts the object's environment provides, by the same secrets as
 * `authMode`: Better Auth's, Clerk's, or the local ones.
 */
export function accountsFor(env: WorkerEnv): Accounts {
  if (env.BETTER_AUTH_SECRET) {
    return betterAuthAccounts(env);
  }
  return env.CLERK_SECRET_KEY ? clerkAccounts(env.CLERK_SECRET_KEY) : localAccounts;
}

const breached = { ok: false, reason: "passwordRejected" } as const;

/**
 * Better Auth's users. A user carries only their organization: the roles and
 * the starting-password hold live on the member row alone. A password found
 * in a known breach (Have I Been Pwned) is refused.
 */
function betterAuthAccounts(env: WorkerEnv): Accounts {
  return {
    async createUser({ name, email, password, metadata }) {
      if (await isPasswordCompromised(password)) {
        return breached;
      }
      return createCredentialUser(env, {
        name,
        email,
        password,
        organizationId: metadata.organizationId,
      });
    },
    // A user's organization never changes, and the roles are not mirrored.
    updateMetadata: () => Promise.resolve(),
    async setPassword(userId, password) {
      if (await isPasswordCompromised(password)) {
        return breached;
      }
      await setCredentialPassword(env, userId, password);
      return { ok: true };
    },
    verifyPassword: (userId, password) => verifyCredentialPassword(env, userId, password),
    async findUserByEmail(email) {
      const found = await findAuthUser(env, email);
      return found && { userId: found.userId, metadata: { organizationId: found.organizationId } };
    },
    async deleteUser(userId) {
      await (await authFor(env).$context).internalAdapter.deleteUser(userId);
    },
    async ban(userId) {
      await setBanned(env, userId, true);
      await endUserSessions(env, userId);
    },
    unban: (userId) => setBanned(env, userId, false),
    endSessions: (userId) => endUserSessions(env, userId),
  };
}

const passwordErrors = new Map<string, PasswordRefusal>(
  Object.entries({
    form_password_length_too_short: "passwordTooShort",
    form_password_size_in_bytes_exceeded: "passwordTooLong",
    form_password_length_too_long: "passwordTooLong",
    form_password_pwned: "passwordRejected",
    form_password_not_strong_enough: "passwordRejected",
    form_password_validation_failed: "passwordRejected",
  }),
);

/** The refusal a Clerk API error stands for, or `undefined` for one that is a failure. */
function refusalOf(error: unknown): "emailTaken" | PasswordRefusal | undefined {
  if (!isClerkAPIResponseError(error)) {
    return undefined;
  }
  for (const { code } of error.errors) {
    if (code === "form_identifier_exists") {
      return "emailTaken";
    }
    const refusal = passwordErrors.get(code);
    if (refusal) {
      return refusal;
    }
  }
  return undefined;
}

/** How long Clerk has to answer a call: its Backend API client sets no timeout of its own. */
const clerkTimeoutMs = 15_000;

/** `call`, or a failure once Clerk has not answered within `clerkTimeoutMs`. */
async function answeredInTime<T>(call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new DOMException("Clerk did not answer in time", "TimeoutError")),
      clerkTimeoutMs,
    );
  });
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

function clerkAccounts(secretKey: string): Accounts {
  const users = createClerkClient({ secretKey }).users;
  return {
    async createUser({ name, email, password, metadata }) {
      try {
        const user = await answeredInTime(
          users.createUser({
            emailAddress: [email],
            password,
            firstName: name,
            publicMetadata: { ...metadata },
          }),
        );
        return { ok: true, userId: user.id };
      } catch (error) {
        const reason = refusalOf(error);
        if (reason) {
          return { ok: false, reason };
        }
        throw error;
      }
    },
    async updateMetadata(userId, metadata) {
      await answeredInTime(users.updateUserMetadata(userId, { publicMetadata: { ...metadata } }));
    },
    async setPassword(userId, password) {
      try {
        await answeredInTime(users.updateUser(userId, { password, signOutOfOtherSessions: false }));
        return { ok: true };
      } catch (error) {
        const reason = refusalOf(error);
        if (reason && reason !== "emailTaken") {
          return { ok: false, reason };
        }
        throw error;
      }
    },
    async verifyPassword(userId, password) {
      try {
        const { verified } = await answeredInTime(users.verifyPassword({ userId, password }));
        return verified;
      } catch (error) {
        // A wrong password answers 422; anything else is a failure.
        if (isClerkAPIResponseError(error) && error.status === 422) {
          return false;
        }
        throw error;
      }
    },
    async findUserByEmail(email) {
      const { data } = await answeredInTime(users.getUserList({ emailAddress: [email], limit: 1 }));
      const user = data[0];
      return user ? { userId: user.id, metadata: user.publicMetadata } : undefined;
    },
    async deleteUser(userId) {
      await answeredInTime(users.deleteUser(userId));
    },
    async ban(userId) {
      await answeredInTime(users.banUser(userId));
    },
    async unban(userId) {
      await answeredInTime(users.unbanUser(userId));
    },
    // Clerk goes with LEO-73; a reset there keeps the sessions it always kept.
    endSessions: () => Promise.resolve(),
  };
}

/**
 * Accounts with no sign-in provider behind them, for the dev sign-in: a new
 * member gets a fresh user id, any password is accepted, and a ban is the
 * member table's active flag alone, which the dev sign-in already checks.
 */
const localAccounts: Accounts = {
  createUser: () => Promise.resolve({ ok: true, userId: `local-${crypto.randomUUID()}` }),
  updateMetadata: () => Promise.resolve(),
  setPassword: () => Promise.resolve({ ok: true }),
  verifyPassword: () => Promise.resolve(true),
  findUserByEmail: () => Promise.resolve(undefined),
  deleteUser: () => Promise.resolve(),
  ban: () => Promise.resolve(),
  unban: () => Promise.resolve(),
  endSessions: () => Promise.resolve(),
};
