import { cleanup } from "@testing-library/react";
import { afterEach } from "vite-plus/test";

// What a test that renders a screen needs before anything opens; import it first. The
// stubs are the ones UI SDK's docs list for jsdom (its `ui-sdk` skill, references/testing.md).

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

// UI SDK's development warnings fail the test.
globalThis.__UI_SDK_STRICT__ = true;

HTMLElement.prototype.showPopover = () => {};
HTMLElement.prototype.hidePopover = () => {};
Element.prototype.getAnimations = () => [];
Element.prototype.scrollIntoView = () => {};
Element.prototype.scrollTo = () => {};
Element.prototype.checkVisibility = () => true;
document.elementFromPoint = () => null;
document.elementsFromPoint = () => [];
window.scrollTo = () => {};
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
document.head.insertAdjacentHTML(
  "beforeend",
  "<style>[popover] { display: block !important }</style>",
);

afterEach(cleanup);
