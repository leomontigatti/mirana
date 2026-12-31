import { expect, test } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";

import { pageAs } from "./steps.test-support.ts";
import { visit } from "./visit.test-support.ts";
import { people, storageStateOf } from "./world.test-support.ts";

// The inbox updates by itself (docs/adr/0016-live-updates-by-signal.md): a patient's message
// arrives as underthing's channel delivers it (here the fake channel's, `src/server/fake-channel-delivery.ts`), and the open inbox and the open conversation
// of a signed-in member show it with no navigation. Other specs add messages
// too, so the conversation is told apart by a number of its own.

test.use({ storageState: storageStateOf("receptionist") });

const patientNumber = "5493514777001";
const firstText = "Hola, ¿tienen turno para el viernes?";
const heldNumber = "5493514777002";
const secondText = "Y también el sábado, si hay lugar";
const searchedNumber = "5493514777003";
const draftNumber = "5493514777004";
const otherNumber = "5493514777005";

/**
 * A patient's text message, delivered to the dev organization as the channel delivers it; with
 * `number` null, from a user Meta names by no phone, whom reception is handed at once.
 */
async function patientWrites(
  request: APIRequestContext,
  text: string,
  number: string | null = patientNumber,
) {
  const whatsappId = `wamid.live-inbox-${crypto.randomUUID()}`;
  const userId = `AR.live-inbox-${crypto.randomUUID()}`;
  const response = await request.post("/api/fake-channel", {
    data: {
      contractVersion: 1,
      // `devOrganizationId` in src/server/caller.ts.
      customerId: "dev-organization",
      events: [
        {
          kind: "message",
          whatsappId,
          from:
            number === null
              ? { phone: null, userId, username: null }
              : { phone: `+${number}`, userId: null, username: null },
          profileName: "Laura",
          sentAt: Date.now(),
          type: "text",
          text,
          payload: JSON.stringify({
            from: number ?? userId,
            id: whatsappId,
            type: "text",
            text: { body: text },
          }),
        },
      ],
    },
  });
  expect(response.status()).toBe(200);
}

test("a patient's message shows in another member's open inbox and open conversation", async ({
  page,
  browser,
  request,
}) => {
  await patientWrites(request, firstText);

  await visit(page, "/conversaciones");
  const lastDigits = patientNumber.slice(-4);
  const row = page.getByRole("link", { name: new RegExp(lastDigits, "u") });
  await expect(row).toContainText(firstText);
  await expect(row).toContainText("1 sin leer");

  const admin = await pageAs(browser, "admin");
  await visit(admin, "/conversaciones");
  await admin.getByRole("link", { name: new RegExp(lastDigits, "u") }).click();
  const chat = admin.getByRole("region", { name: "Mensajes" });
  await expect(chat).toContainText(firstText);
  // One member has it on their screen: it is read for everyone.
  await expect(row).not.toContainText("sin leer");

  await patientWrites(request, secondText);

  await expect(row).toContainText(secondText);
  await expect(chat).toContainText(secondText);
  await admin.context().close();
});

test("keeps what a member typed when a colleague replies, and asks before replying in their place", async ({
  page,
  browser,
  request,
}) => {
  await patientWrites(request, firstText, heldNumber);
  const lastDigits = heldNumber.slice(-4);
  await visit(page, "/conversaciones");
  await page.getByRole("link", { name: new RegExp(lastDigits, "u") }).click();
  const reply = "Te confirmo el turno del viernes en un rato.";
  await page.getByLabel("Respuesta").fill(reply);

  const admin = await pageAs(browser, "admin");
  await visit(admin, "/conversaciones");
  await admin.getByRole("link", { name: new RegExp(lastDigits, "u") }).click();
  await admin.getByLabel("Respuesta").fill("Hola, ya te respondemos.");
  await admin.getByRole("button", { name: "Enviar" }).click();

  const whoAnswers = page.getByRole("region", { name: "Quién responde" });
  await expect(whoAnswers).toContainText(`Tomada por ${people.admin.name}`);
  await expect(page.getByLabel("Respuesta")).toHaveValue(reply);

  await page.getByRole("button", { name: "Enviar" }).click();
  const chat = page.getByRole("region", { name: "Mensajes" });
  await expect(page.getByRole("button", { name: "Responder" })).toBeVisible();
  // The dialog hides the page behind it from the accessibility tree.
  await expect(
    page.getByRole("region", { name: "Mensajes", includeHidden: true }),
  ).not.toContainText(reply);
  await expect(
    page.getByRole("region", { name: "Quién responde", includeHidden: true }),
  ).toContainText(`Tomada por ${people.admin.name}`);
  await page.getByRole("button", { name: "Responder" }).click();

  await expect(chat).toContainText(reply);
  await expect(whoAnswers).toContainText(`Tomada por ${people.receptionist.name}`);
  await admin.context().close();
});

test("a patient's message shows in a member's open search results", async ({ page, request }) => {
  await patientWrites(request, firstText, searchedNumber);
  await visit(page, "/conversaciones");
  const lastDigits = searchedNumber.slice(-4);
  await page.getByRole("textbox", { name: "Buscar conversación" }).fill(lastDigits);
  const row = page.getByRole("link", { name: new RegExp(lastDigits, "u") });
  await expect(row).toContainText(firstText);

  await patientWrites(request, secondText, searchedNumber);

  await expect(row).toContainText(secondText);
});

test("a draft stays with its conversation, and a read one leaves the unread view", async ({
  page,
  request,
}) => {
  const draft = "Te confirmo en un rato";
  await patientWrites(request, firstText, draftNumber);
  await patientWrites(request, firstText, otherNumber);
  await visit(page, "/conversaciones");
  const list = page.getByRole("region", { name: "Conversaciones", exact: true });
  const rowOf = (number: string) =>
    list.getByRole("link", { name: new RegExp(number.slice(-4), "u") });
  const replyBox = page.getByRole("textbox", { name: "Respuesta" });

  await rowOf(draftNumber).click();
  await replyBox.fill(draft);
  await expect(rowOf(draftNumber)).toContainText("Sin enviar");
  await list.getByRole("button", { name: /Sin leer/u }).click();
  await expect(rowOf(otherNumber)).toBeVisible();
  await expect(rowOf(draftNumber)).toHaveCount(0);

  // The other's box has none of it.
  await rowOf(otherNumber).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(otherNumber.slice(-4), "u") }),
  ).toBeVisible();
  await expect(replyBox).toHaveValue("");
  await list.getByRole("button", { name: "Todas" }).click();
  await rowOf(draftNumber).click();
  await expect(replyBox).toHaveValue(draft);
});

test("a handoff to reception shows on an open notifications page of a member it goes to", async ({
  browser,
  request,
}) => {
  // The dev organization names no handoff contact, so a handoff to reception goes to the admins.
  const admin = await pageAs(browser, "admin");
  await visit(admin, "/notificaciones");
  const handoffs = admin
    .getByRole("listitem")
    .filter({ hasText: "Te derivaron una conversación de WhatsApp" });
  const before = await handoffs.count();

  await patientWrites(request, firstText, null);

  await expect.poll(() => handoffs.count()).toBeGreaterThan(before);
  await admin.context().close();
});
