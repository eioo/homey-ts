import { expect, test } from "bun:test";
import { decodeDevice, decodeDeviceList } from "../../src/internal/decode-device.js";

test("projects a synthetic device map without exposing unreviewed metadata", async () => {
  const fixture = new URL("../../fixtures/devices/synthetic-list.json", import.meta.url);
  const wire: unknown = await Bun.file(fixture).json();
  expect(decodeDeviceList(wire)).toEqual([
    {
      id: "fake-device-123",
      name: "Example lamp",
      class: "light",
      note: null,
      capabilities: ["onoff", "dim", "light_mode", "vendor.custom#fake-device-123"],
    },
  ]);
});

test("preserves missing fields, explicit null notes and empty lists", () => {
  expect(decodeDevice({ id: "abc" })).toEqual({ id: "abc" });
  expect(decodeDevice({ id: "abc", note: null, capabilities: [] })).toEqual({
    id: "abc",
    note: null,
    capabilities: [],
  });
  expect(decodeDeviceList({})).toEqual([]);
});

test("rejects malformed entries without echoing payload values", () => {
  for (const wire of [
    null,
    [],
    {},
    { id: " " },
    { id: "abc", name: null },
    { id: "abc", class: 2 },
    { id: "abc", note: false },
    { id: "abc", capabilities: null },
    { id: "abc", capabilities: ["onoff", 2] },
  ]) {
    expect(() => decodeDevice(wire)).toThrow(/^Invalid device response:/);
  }
  for (const wire of [null, [], { "private-map-key": { id: "private-id" } }]) {
    expect(() => decodeDeviceList(wire)).toThrow(/^Invalid device list response:[^.]+\.$/);
    expect(() => decodeDeviceList(wire)).not.toThrow(/private-/);
  }
});
