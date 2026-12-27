// The `object` oxlint JS plugin: the organization object's rules of
// docs/agents/coding-standards.md that a machine can judge. `vite.config.ts` turns
// them on; docs/agents/validation.md names them.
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

const contains = (outer, node) => outer.start <= node.start && node.end <= outer.end;

// Whether `call` is a transaction whose callback holds `node`.
function runsInside(call, node) {
  const work = call.type === "CallExpression" ? transactionCallback(call) : undefined;
  return work !== undefined && contains(work, node);
}

// Whether `node` sits inside a transaction's callback, at any depth.
function inTransaction(node) {
  for (let at = node.parent; at; at = at.parent) {
    if (runsInside(at, node)) return true;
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
        "Write a transaction's callback inline, as `database.transaction((tx) => …)`, so lint can check that it is synchronous (docs/agents/coding-standards.md).",
      async:
        "A transaction runs synchronously: an async callback or an `await` inside it lets another event in between the check and its write, so the check no longer holds. Await the outside call first, then check and write in one synchronous transaction (docs/agents/coding-standards.md).",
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
const PLAIN = new Set(["Identifier", "Literal"]);
const isPlain = (node) =>
  node?.type === "ArrayExpression" ? node.elements.every(isPlain) : PLAIN.has(node?.type);

// `this.as`, by that name and no computed one.
const isThisAs = (callee) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "ThisExpression" &&
  !callee.computed &&
  callee.property.name === "as";

const takesInlineWork = ([caller, requirement, work, ...rest]) =>
  [caller, requirement].every(isPlain) && FUNCTIONS.has(work?.type) && rest.length === 0;

const withoutAwait = (node) => (node?.type === "AwaitExpression" ? node.argument : node);

// `this.as(caller, requirement, (acting) => …)`, or awaited: the work inline.
function isAs(node) {
  const call = withoutAwait(node);
  return (
    call?.type === "CallExpression" && isThisAs(call.callee) && takesInlineWork(call.arguments)
  );
}

// A method whose whole body is `return this.as(…)`, and whose parameters run nothing: a
// default or a destructured one runs before `as` authorizes.
function isOneAs({ body, params }) {
  const [only, ...rest] = body.body;
  return (
    rest.length === 0 &&
    only?.type === "ReturnStatement" &&
    isAs(only.argument) &&
    params.every((param) => param.type === "Identifier")
  );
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
        "A public method of the organization object is one `return this.as(caller, requirement, (acting) => …)`, so the member table authorizes the caller before anything runs (docs/agents/coding-standards.md). An entry point that takes no caller (a platform handler, or a call the Worker makes before anyone signs in) is named in this rule's `unauthorized` list in vite.config.ts, with why.",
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
    // `constructor(public field)` declares a public field too.
    const checkParameterProperties = (params) => {
      for (const param of params) {
        if (param.type !== "TSParameterProperty") continue;
        if ((param.accessibility ?? "public") !== "public") continue;
        context.report({ node: param, messageId: "unauthorized" });
      }
    };
    const checkMethod = (node) => {
      if (isExempt(node) || isOneAs(node.value)) return;
      context.report({ node: node.key, messageId: "unauthorized" });
    };
    const checkField = (node) => {
      if (!isPublic(node) || isExempt(node)) return;
      context.report({ node: node.key, messageId: "unauthorized" });
    };
    return {
      "ClassBody > MethodDefinition"(node) {
        // An overload signature has no body: its implementation is checked.
        if (!isPublic(node) || !node.value.body) return;
        if (node.kind === "constructor") checkParameterProperties(node.value.params);
        else checkMethod(node);
      },
      // A public field RPC can reach holds no state of the object's and no work.
      "ClassBody > PropertyDefinition": checkField,
      "ClassBody > AccessorProperty": checkField,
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
