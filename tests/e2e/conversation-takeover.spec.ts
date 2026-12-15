import { expect, test } from "@playwright/test";

import { visit } from "./steps.test-support.ts";
import { people, seededIncomingMessages, storageStateOf } from "./world.test-support.ts";

// Replying from the inbox as reception walks it: the unknown number's
// conversation, which has no handoff, taken over by a reply, and given back
// to the assistant. Meta is answered inside the Worker
// (`src/dev/fake-channel.ts`); this spec alone changes a conversation.

test.use({ storageState: storageStateOf("receptionist") });

const unknownNumber = seededIncomingMessages.at(-1)!.from;

test("takes a conversation over by replying, and gives it back", async ({ page }) => {
  await visit(page, "/conversaciones");
  // The number as the inbox writes it, the phone as stored, such as `+5493514999999`.
  const lastDigits = unknownNumber.replace(/\D/gu, "").slice(-4);
  await page.getByRole("link", { name: new RegExp(lastDigits, "u") }).click();
  const whoAnswers = page.getByRole("region", { name: "Quién responde" });
  await expect(whoAnswers).toContainText("Asistente");

  const reply = "Hola, te escribo desde recepción por tu consulta.";
  await page.getByLabel("Respuesta").fill(reply);
  await page.getByRole("button", { name: "Enviar" }).click();

  const chat = page.getByRole("region", { name: "Mensajes" });
  await expect(chat).toContainText(reply);
  await expect(chat).toContainText(people.receptionist.name);
  await expect(page.getByLabel("Respuesta")).toHaveValue("");
  await expect(whoAnswers).toContainText(`Tomada por ${people.receptionist.name}`);

  await whoAnswers.getByRole("button", { name: "Devolver al asistente" }).click();
  await expect(whoAnswers).toContainText("Asistente");
  await expect(whoAnswers.getByRole("button", { name: "Devolver al asistente" })).toHaveCount(0);
});
