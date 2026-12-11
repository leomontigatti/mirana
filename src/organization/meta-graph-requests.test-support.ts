import type { componentsToSend } from "#/organization/meta-template-components.test-support.ts";

// The shapes of what `meta-graph.test-support.ts` posts to a number's `/messages`.

/** A message's type and its body, as `/messages` takes them. */
export type MessageContent =
  | {
      type: "template";
      template: {
        name: string;
        language: { code: string };
        components?: ReturnType<typeof componentsToSend>;
      };
    }
  | { type: "text"; text: { body: string; preview_url: boolean } };

/** What the number's `/messages` takes: a message to send, or a read receipt with typing shown. */
export type MessageRequest =
  | ({ recipient_type: "individual"; to: string } & MessageContent)
  | { status: "read"; message_id: string; typing_indicator: { type: "text" } };
