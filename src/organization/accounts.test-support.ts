import type {
  AccountMetadata,
  Accounts,
  CreateUserResult,
  PasswordRefusal,
  SetPasswordResult,
} from "#/organization/accounts.ts";

// The sign-in provider's accounts faked, for the organization object's tests;
// `organization.test-support.ts` re-exports it.

type Call = { [K in keyof Accounts]: [K, ...Parameters<Accounts[K]>] }[keyof Accounts];

type UserRefusal = Extract<CreateUserResult, { ok: false }>["reason"];

interface FakeUser {
  userId: string;
  email: string;
  metadata: Partial<AccountMetadata>;
}

/**
 * A stand-in for the sign-in accounts. It records every call, keeps one user per
 * email, and accepts a password only when it is the user's current one.
 */
class FakeAccounts implements Accounts {
  calls: Call[] = [];
  lastUserId: string | undefined;
  readonly #passwords = new Map<string, string>();
  readonly #users = new Map<string, FakeUser>();
  readonly #holds = new Map<keyof Accounts, Promise<void>>();
  readonly #failures = new Set<keyof Accounts>();
  #refusal: UserRefusal | undefined;
  #passwordRefusal: PasswordRefusal | undefined;

  /** Forgets the calls and the users: what each test starts from. */
  reset() {
    this.calls = [];
    this.#users.clear();
    this.#holds.clear();
    this.#failures.clear();
    this.#refusal = undefined;
    this.#passwordRefusal = undefined;
  }

  /** Makes the next `method` call throw, after it is recorded: the accounts unreachable. */
  failNext(method: keyof Accounts) {
    this.#failures.add(method);
  }

  /** Refuses the next user created, as the accounts would. */
  refuseNext(reason: UserRefusal) {
    this.#refusal = reason;
  }

  /** Refuses the next password set, as the accounts would, and keeps the old one. */
  refuseNextPassword(reason: PasswordRefusal) {
    this.#passwordRefusal = reason;
  }

  /** Forgets every password, so any current password is wrong. */
  rejectPasswords() {
    this.#passwords.clear();
  }

  /** A user the accounts already hold, as an earlier create that never became a member leaves it. */
  addUser(email: string, metadata: Partial<AccountMetadata>) {
    const userId = `user-${crypto.randomUUID()}`;
    this.#users.set(userId, { userId, email, metadata });
    return userId;
  }

  /** Whether the accounts still hold `userId`. */
  hasUser(userId: string) {
    return this.#users.has(userId);
  }

  /**
   * Makes the next `method` call wait, after it is recorded and has taken
   * effect, until the returned function is called: the accounts answering slowly.
   */
  hold(method: keyof Accounts) {
    let release = () => {};
    this.#holds.set(
      method,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return () => release();
  }

  async #answer<T>(method: keyof Accounts, value: T): Promise<T> {
    const held = this.#holds.get(method);
    this.#holds.delete(method);
    await held;
    if (this.#failures.delete(method)) {
      throw new Error(`The accounts are unreachable (${method})`);
    }
    return value;
  }

  createUser(user: Parameters<Accounts["createUser"]>[0]): Promise<CreateUserResult> {
    this.calls.push(["createUser", user]);
    const refusal = this.#refusal;
    this.#refusal = undefined;
    if (refusal) {
      return this.#answer("createUser", { ok: false, reason: refusal });
    }
    if ([...this.#users.values()].some((existing) => existing.email === user.email)) {
      return this.#answer("createUser", { ok: false, reason: "emailTaken" });
    }
    const userId = `user-${crypto.randomUUID()}`;
    this.lastUserId = userId;
    this.#users.set(userId, { userId, email: user.email, metadata: user.metadata });
    this.#passwords.set(userId, user.password);
    return this.#answer("createUser", { ok: true, userId });
  }

  updateMetadata(...call: Parameters<Accounts["updateMetadata"]>) {
    this.calls.push(["updateMetadata", ...call]);
    const [userId, metadata] = call;
    const user = this.#users.get(userId);
    if (user) {
      user.metadata = { ...user.metadata, ...metadata };
    }
    return this.#answer("updateMetadata", undefined);
  }

  setPassword(userId: string, password: string): Promise<SetPasswordResult> {
    this.calls.push(["setPassword", userId, password]);
    const refusal = this.#passwordRefusal;
    this.#passwordRefusal = undefined;
    if (refusal) {
      return this.#answer("setPassword", { ok: false, reason: refusal });
    }
    this.#passwords.set(userId, password);
    return this.#answer("setPassword", { ok: true });
  }

  verifyPassword(userId: string, password: string) {
    this.calls.push(["verifyPassword", userId, password]);
    return this.#answer("verifyPassword", this.#passwords.get(userId) === password);
  }

  findUserByEmail(email: string) {
    this.calls.push(["findUserByEmail", email]);
    const user = [...this.#users.values()].find((existing) => existing.email === email);
    return this.#answer(
      "findUserByEmail",
      user && { userId: user.userId, metadata: { ...user.metadata } },
    );
  }

  deleteUser(userId: string) {
    this.calls.push(["deleteUser", userId]);
    this.#users.delete(userId);
    return this.#answer("deleteUser", undefined);
  }

  ban(userId: string) {
    this.calls.push(["ban", userId]);
    return this.#answer("ban", undefined);
  }

  unban(userId: string) {
    this.calls.push(["unban", userId]);
    return this.#answer("unban", undefined);
  }

  endSessions(userId: string) {
    this.calls.push(["endSessions", userId]);
    return this.#answer("endSessions", undefined);
  }
}

/**
 * The accounts a test installs in place of the real ones, with
 * `vi.mock(import("#/organization/accounts.ts"), …)` returning it from
 * `accountsFor`. The object and the test share one isolate, so the test reads
 * the calls the object made.
 */
export const fakeAccounts = new FakeAccounts();
