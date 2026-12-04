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
// Better Auth's users (`src/server/auth.ts`). The organization's object calls
// it; its tests fake it. Without a secret (a fresh clone, the browser suite) the
// object uses the local accounts below, which keep no passwords.

/** What the object tells the accounts about a member's user. */
export interface AccountMetadata {
  organizationId: string;
  roles: readonly Role[];
}

/** A user found by email, with the metadata it carries. */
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
 * `authMode`: Better Auth's, or the local ones.
 */
export function accountsFor(env: WorkerEnv): Accounts {
  return env.BETTER_AUTH_SECRET ? betterAuthAccounts(env) : localAccounts;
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
