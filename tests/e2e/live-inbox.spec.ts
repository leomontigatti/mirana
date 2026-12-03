import { createHmac } from "node:crypto";

import { expect, test } from "@playwright/test";
import type { APIRequestContext, Browser } from "@playwright/test";

import { storageStateOf } from "./world.test-support.ts";

// The inbox updates by itself (docs/adr/0016-live-updates-by-signal.md): a patient's message
// arrives through Meta's webhook, and the open inbox and the open conversation
// of a signed-in member show it with no navigation. Other specs add messages
// too, so the conversation is told apart by a number of its own.

test.use({ storageState: storageStateOf("receptionist") });

const appSecret = "e2e-app-secret";
const phoneNumberId = "100000000000000";
const patientNumber = "5493514777001";
const firstText = "Hola, ¿tienen turno para el viernes?";
const secondText = "Y también el sábado, si hay lugar";

async function pageAs(browser: Browser, role: "admin" | "receptionist") {
  const context = await browser.newContext({ storageState: storageStateOf(role) });
  return context.newPage();
}

/** A patient's text message, signed and posted to the webhook as Meta does. */
async function patientWrites(request: APIRequestContext, text: string) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "100000000000001",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15550783881", phone_number_id: phoneNumberId },
              contacts: [{ profile: { name: "Laura" }, wa_id: patientNumber }],
              messages: [
                {
                  from: patientNumber,
                  id: `wamid.live-inbox-${crypto.randomUUID()}`,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: "text",
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const signature = `sha256=${createHmac("sha256", appSecret).update(body).digest("hex")}`;
  const response = await request.post("/api/whatsapp", {
    headers: { "x-hub-signature-256": signature, "content-type": "application/json" },
    data: body,
  });
  expect(response.status()).toBe(200);
}

test("a patient's message shows in another member's open inbox and open conversation", async ({
  page,
  browser,
  request,
}) => {
  await patientWrites(request, firstText);

  await page.goto("/conversaciones");
  const lastDigits = patientNumber.slice(-4);
  const row = page.getByRole("row").filter({ hasText: new RegExp(lastDigits, "u") });
  await expect(row).toContainText(firstText);

  const admin = await pageAs(browser, "admin");
  await admin.goto("/conversaciones");
  await admin.getByRole("link", { name: new RegExp(lastDigits, "u") }).click();
  const chat = admin.getByRole("group", { name: "Mensajes" });
  await expect(chat).toContainText(firstText);

  await patientWrites(request, secondText);

  await expect(row).toContainText(secondText);
  await expect(chat).toContainText(secondText);
  await admin.context().close();
});
