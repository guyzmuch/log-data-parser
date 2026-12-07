import { describe, expect, it } from "vitest";
import { normalizeProfile } from "@/core/profile/validateProfile";
import { createDefaultDisplayConfig, createProfile } from "@/core/profile/createProfile";
import type { DelimiterParsingConfig } from "@/core/parsing/types";

function validProfile() {
  const parsing: DelimiterParsingConfig = {
    kind: "delimiter",
    delimiter: ",",
    hasHeaderRow: false,
    stripQuotes: false,
    trimBoundaryPartials: false,
    expectedFieldCount: 2,
  };
  return createProfile({ name: "test", parsing, display: createDefaultDisplayConfig(["a", "b"]) });
}

describe("normalizeProfile", () => {
  it("keeps anonymized columns of a known kind, and drops the others", () => {
    const profile = validProfile();
    const raw = { ...profile, display: { ...profile.display, anonymizedFields: { a: "email", b: "tattoo", c: 3 } } };
    expect(normalizeProfile(raw)!.display.anonymizedFields).toEqual({ a: "email" });
    expect(normalizeProfile(profile)!.display.anonymizedFields).toBeUndefined();
  });

  it("accepts a genuine Profile unchanged", () => {
    const profile = validProfile();
    expect(normalizeProfile(profile)).toEqual(profile);
  });

  it("keeps valid Derived Field specs, labels and search state", () => {
    const profile = validProfile();
    profile.display.derivedFieldSelections = [
      { kind: "date", sourceFieldKey: "a", representation: "iso" },
      { kind: "date", sourceFieldKey: "a", representation: "timezone", timezone: "Europe/Paris" },
      { kind: "unescape", sourceFieldKey: "b" },
      { kind: "json-key", sourceFieldKey: "b", jsonKey: "user" },
    ];
    profile.display.fieldLabels = { a: "Alpha" };
    profile.display.searchState = { term: "x", mode: "filter" };
    expect(normalizeProfile(profile)).toEqual(profile);
  });

  it.each([
    [null],
    [undefined],
    ["a string"],
    [42],
    [[]],
    [{}],
    [{ id: "1", name: "x", createdAt: "d", updatedAt: "d" }], // missing parsing/display
    [{ ...validProfile(), id: 123 }], // wrong type for id
    [{ ...validProfile(), parsing: "not-an-object" }],
    [{ ...validProfile(), parsing: { kind: "regex" } }], // unsupported parsing kind
    [{ ...validProfile(), parsing: { ...validProfile().parsing, delimiter: "xx" } }],
    [{ ...validProfile(), parsing: { ...validProfile().parsing, expectedFieldCount: "2" } }],
    [{ ...validProfile(), display: "not-an-object" }],
  ])("rejects %p", (value) => {
    expect(normalizeProfile(value)).toBeUndefined();
  });

  it("accepts the optional quoteAware flag, and rejects one that isn't a boolean", () => {
    const profile = validProfile();
    expect(normalizeProfile({ ...profile, parsing: { ...profile.parsing, quoteAware: true } })?.parsing).toMatchObject({
      quoteAware: true,
    });
    expect(normalizeProfile({ ...profile, parsing: { ...profile.parsing, quoteAware: "yes" } })).toBeUndefined();
  });

  it("drops Derived Field specs of an unsupported kind or with missing parts, keeping the rest", () => {
    const profile = validProfile();
    const stored = {
      ...profile,
      display: {
        ...profile.display,
        derivedFieldSelections: [
          { kind: "trim", sourceFieldKey: "a" }, // removed kind
          { kind: "date", sourceFieldKey: "a", representation: "raw" }, // removed representation
          { kind: "json-key", sourceFieldKey: "a" }, // missing jsonKey
          { kind: "unescape" }, // missing sourceFieldKey
          "garbage",
          { kind: "unescape", sourceFieldKey: "a" },
        ],
      },
    };
    expect(normalizeProfile(stored)?.display.derivedFieldSelections).toEqual([{ kind: "unescape", sourceFieldKey: "a" }]);
  });

  it("defaults missing or malformed display arrays instead of rejecting the Profile", () => {
    const profile = validProfile();
    const stored = { ...profile, display: { visibleFieldKeys: "nope", searchState: { term: 1 } } };
    expect(normalizeProfile(stored)?.display).toEqual({
      visibleFieldKeys: [],
      fieldLabels: {},
      derivedFieldSelections: [],
    });
  });

  it("filters non-string visible keys and non-string labels", () => {
    const profile = validProfile();
    const stored = {
      ...profile,
      display: { ...profile.display, visibleFieldKeys: ["a", 3, null, "b"], fieldLabels: { a: "A", b: 7 } },
    };
    const display = normalizeProfile(stored)?.display;
    expect(display?.visibleFieldKeys).toEqual(["a", "b"]);
    expect(display?.fieldLabels).toEqual({ a: "A" });
  });
});

describe("normalizeProfile views", () => {
  it("keeps well-formed views and a matching activeViewId", () => {
    const views = [
      { id: "a", name: "A", visibleFieldKeys: ["a"], fieldOrder: ["a", "b"] },
      { id: "b", name: "B", visibleFieldKeys: ["b"] },
    ];
    const result = normalizeProfile({ ...validProfile(), views, activeViewId: "b" });
    expect(result?.views).toEqual(views);
    expect(result?.activeViewId).toBe("b");
  });

  it("drops malformed and duplicate views, and an activeViewId that matches none", () => {
    const result = normalizeProfile({
      ...validProfile(),
      views: [{ id: "a", name: "A", visibleFieldKeys: ["a"] }, { id: "a", name: "dup", visibleFieldKeys: [] }, { id: 3 }, "x"],
      activeViewId: "zzz",
    });
    expect(result?.views).toEqual([{ id: "a", name: "A", visibleFieldKeys: ["a"] }]);
    expect(result).not.toHaveProperty("activeViewId");
  });

  it("leaves views out when none are usable", () => {
    expect(normalizeProfile({ ...validProfile(), views: [{}] })).not.toHaveProperty("views");
  });
});
