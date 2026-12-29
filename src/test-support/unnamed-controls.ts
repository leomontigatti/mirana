import { getConfig, screen } from "@testing-library/react";
import type { createAgent } from "@ui-sdk/react/agent";

type Agent = ReturnType<typeof createAgent>;

const roles = [
  "button",
  "checkbox",
  "combobox",
  "dialog",
  "link",
  "listbox",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
];

/** The components the assistant sees on the page, without the snapshot's own notes about it. */
export function componentsSeen(agent: Agent) {
  return agent
    .snapshot()
    .filter(
      (entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed",
    );
}

function unnamedNow(agent: Agent) {
  return [
    ...componentsSeen(agent)
      .filter((entry) => !entry.label)
      .map((entry) => entry.component),
    // What the snapshot leaves out: links, and the parts inside a component.
    ...roles.flatMap((role) => screen.queryAllByRole(role, { name: "" }).map(() => role)),
  ];
}

async function setOpen(agent: Agent, ref: string, open: boolean) {
  // Lets React render while the bridge waits for the change it made; `act` would hold
  // it back until the end.
  await getConfig().asyncWrapper(async () => {
    const { ok, error } = await agent.act({
      steps: [{ ref, action: "setOpen", args: [open] }],
    });
    if (!ok) throw new Error(`${ref}: ${error?.message}`);
  });
}

/**
 * The controls on the page with no name, by component or role: as it stands, and with
 * each popup and drawer open in turn, one found inside another included.
 */
export async function unnamedControls(
  agent: Agent,
  opened: Set<string> = new Set(),
): Promise<string[]> {
  const unnamed = unnamedNow(agent);
  for (const { ref, actions } of componentsSeen(agent)) {
    if (!actions.includes("setOpen") || opened.has(ref)) continue;
    opened.add(ref);
    await setOpen(agent, ref, true);
    unnamed.push(...(await unnamedControls(agent, opened)));
    await setOpen(agent, ref, false);
  }
  return unnamed;
}
