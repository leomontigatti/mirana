import { describe, expect, it } from "vite-plus/test";

import { matchingOptions, optionSections } from "#/components/filter-groups.ts";

describe("filter groups", () => {
  it("match options whatever the case and accents typed", () => {
    const options = [
      { value: "1", label: "José Pérez" },
      { value: "2", label: "Ana Gómez" },
    ];

    expect(matchingOptions(options, " jose ")).toEqual([options[0]]);
    expect(matchingOptions(options, "GÓMEZ")).toEqual([options[1]]);
    expect(matchingOptions(options, "")).toEqual(options);
  });

  it("keep options under their section, in order", () => {
    const options = [
      { value: "1", label: "Uno", section: "Centro" },
      { value: "2", label: "Dos", section: "Norte" },
      { value: "3", label: "Tres", section: "Centro" },
    ];

    expect(optionSections(options)).toEqual([
      { name: "Centro", options: [options[0], options[2]] },
      { name: "Norte", options: [options[1]] },
    ]);
  });

  it("put options with no section in one nameless section", () => {
    const options = [{ value: "1", label: "Uno" }];

    expect(optionSections(options)).toEqual([{ name: undefined, options }]);
  });
});
