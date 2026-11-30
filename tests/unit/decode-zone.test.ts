import { expect, test } from "bun:test";
import { decodeZoneList } from "../../src/internal/decode-zone.js";

test("preserves missing and null parents without resolving zone references", () => {
  expect(decodeZoneList({})).toEqual([]);
  expect(
    decodeZoneList({
      a: { id: "a", root: true },
      b: { id: "b", parent: "unlisted" },
      c: { id: "c", parent: null },
    }),
  ).toEqual([{ id: "a" }, { id: "b", parent: "unlisted" }, { id: "c", parent: null }]);
});

test("rejects malformed maps and entries without including private values", () => {
  for (const wire of [
    null,
    [],
    { a: [] },
    { a: {} },
    { a: { id: "private-id" } },
    { " ": { id: " " } },
    { a: { id: "a", name: null } },
    { a: { id: "a", parent: {} } },
  ]) {
    expect(() => decodeZoneList(wire)).toThrow(/^Invalid zone list response:/);
    expect(() => decodeZoneList(wire)).not.toThrow(/private-id/);
  }
});
