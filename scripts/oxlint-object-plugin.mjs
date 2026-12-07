// The `object` oxlint JS plugin: the organization object's rules of
// docs/agents/coding-standards.md that a machine can judge. `vite.config.ts` turns
// them on; its tests are tests/lint/object-rules.test.ts.
//
// - `no-await-in-transaction`: an async function or an `await` inside a `.transaction(` callback,
//   which is written inline so the rule can read it.
// - `authorized-methods`: a public method of the object that is not one
//   `return this.as(…)`, outside the entry points its `unauthorized` option names.

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

// `database.transaction(…)`, `this.database.transaction(…)`.
const isTransaction = (node) =>
  node.callee.type === "MemberExpression" &&
  !node.callee.computed &&
  node.callee.property.name === "transaction";

// The inline callback a transaction runs.
function transactionCallback(node) {
  const work = isTransaction(node) ? node.arguments[0] : undefined;
  return FUNCTIONS.has(work?.type) ? work : undefined;
}

// Whether `node` sits inside a transaction's callback, at any depth.
function inTransaction(node) {
  for (let at = node.parent; at; at = at.parent) {
    const work = at.type === "CallExpression" ? transactionCallback(at) : undefined;
    if (work && work.start <= node.start && node.end <= work.end) return true;
  }
  return false;
}

const noAwaitInTransaction = {
  meta: {
    type: "problem",
    docs: {
      description: "A transaction is synchronous: no async callback and no await inside it.",
    },
    messages: {
      inline:
        "Write a transaction's callback inline, as `database.transaction((tx) => …)`, so lint can check that it is synchronous (docs/agents/coding-standards.md#underthing-rules).",
      async:
        "A transaction runs synchronously: an async callback or an `await` inside it lets another event in between the check and its write, which is what stops double booking (ADR-0003), and a write after the await is missed by the alarm. Await the outside call first, then check and write in one synchronous transaction (docs/agents/coding-standards.md#underthing-rules).",
    },
    schema: [],
  },
  create(context) {
    const report = (node) => context.report({ node, messageId: "async" });
    const checkFunction = (node) => {
      if (node.async && inTransaction(node)) report(node);
    };
    return {
      CallExpression(node) {
        if (isTransaction(node) && !transactionCallback(node)) {
          context.report({ node, messageId: "inline" });
        }
      },
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,
      FunctionDeclaration: checkFunction,
      AwaitExpression(node) {
        if (inTransaction(node)) report(node);
      },
    };
  },
};

// What `as` may take before its callback: a name, a literal or a list of them,
// never a call, so nothing runs before the caller is authorized.
const isPlain = (node) =>
  node?.type === "Identifier" ||
  node?.type === "Literal" ||
  (node?.type === "ArrayExpression" && node.elements.every(isPlain));

// `this.as(caller, requirement, (acting) => …)`, or awaited: the work inline.
function isAs(node) {
  const call = node?.type === "AwaitExpression" ? node.argument : node;
  if (
    call?.type !== "CallExpression" ||
    call.callee.type !== "MemberExpression" ||
    call.callee.object.type !== "ThisExpression" ||
    call.callee.computed ||
    call.callee.property.name !== "as"
  ) {
    return false;
  }
  const [caller, requirement, work, ...rest] = call.arguments;
  return isPlain(caller) && isPlain(requirement) && FUNCTIONS.has(work?.type) && rest.length === 0;
}

// A member RPC reaches: not `#private`, `protected`, `private` nor `static`.
const isPublic = (member) =>
  member.key.type !== "PrivateIdentifier" &&
  !member.static &&
  (member.accessibility ?? "public") === "public";

const authorizedMethods = {
  meta: {
    type: "problem",
    docs: {
      description: "Every public method of the organization object authorizes its caller first.",
    },
    messages: {
      unauthorized:
        "A public method of the organization object is one `return this.as(caller, requirement, (acting) => …)`, so the member table authorizes the caller before anything runs (docs/agents/coding-standards.md#underthing-rules). An entry point that takes no caller (a platform handler, or a call the Worker makes before anyone signs in) is named in this rule's `unauthorized` list in vite.config.ts, with why.",
    },
    schema: [
      {
        type: "object",
        properties: { unauthorized: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const names = new Set(context.options[0]?.unauthorized ?? []);
    // A computed key's runtime name is not its source text, so the list never exempts it.
    const isExempt = (member) => !member.computed && names.has(member.key.name);
    const isOneAs = (body) =>
      body?.type === "BlockStatement" &&
      body.body.length === 1 &&
      body.body[0].type === "ReturnStatement" &&
      isAs(body.body[0].argument);
    // `constructor(public field)` declares a public field too.
    const checkParameterProperties = (params) => {
      for (const param of params) {
        if (param.type !== "TSParameterProperty") continue;
        if ((param.accessibility ?? "public") !== "public") continue;
        context.report({ node: param, messageId: "unauthorized" });
      }
    };
    return {
      "ClassBody > MethodDefinition"(node) {
        // An overload signature has no body: its implementation is checked.
        if (!isPublic(node) || !node.value.body) return;
        if (node.kind === "constructor") {
          checkParameterProperties(node.value.params);
          return;
        }
        // A default or a destructured parameter runs before `as` authorizes.
        const plainParameters = node.value.params.every((param) => param.type === "Identifier");
        if (isExempt(node) || (plainParameters && isOneAs(node.value.body))) return;
        context.report({ node: node.key, messageId: "unauthorized" });
      },
      // A public field RPC can reach holds no state of the object's and no work.
      "ClassBody > PropertyDefinition"(node) {
        if (!isPublic(node) || isExempt(node)) return;
        context.report({ node: node.key, messageId: "unauthorized" });
      },
      "ClassBody > AccessorProperty"(node) {
        if (!isPublic(node) || isExempt(node)) return;
        context.report({ node: node.key, messageId: "unauthorized" });
      },
    };
  },
};

export default {
  meta: { name: "object" },
  rules: {
    "authorized-methods": authorizedMethods,
    "no-await-in-transaction": noAwaitInTransaction,
  },
};
