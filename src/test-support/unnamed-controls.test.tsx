// @vitest-environment jsdom
import "#/test-support/jsdom.ts";

import { render } from "@testing-library/react";
import { createAgent } from "@ui-sdk/react/agent";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuCheckboxItem, MenuContent, MenuTrigger } from "@ui-sdk/react/menu";
import { expect, test } from "vite-plus/test";

import { unnamedControls } from "#/test-support/unnamed-controls.ts";

const agent = createAgent();

test("finds an item with no name inside a closed menu", async () => {
  render(
    <Menu>
      <MenuTrigger>Ver</MenuTrigger>
      <MenuContent>
        <MenuCheckboxItem value="archived" />
      </MenuContent>
    </Menu>,
  );

  expect(await unnamedControls(agent)).toEqual(["menuitemcheckbox"]);
});

test("finds a component with no name, and a link with none", async () => {
  render(
    <>
      <Button />
      <Button>Guardar</Button>
      <a href="/">{}</a>
    </>,
  );

  expect(await unnamedControls(agent)).toEqual(["button", "button", "link"]);
});
