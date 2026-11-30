import { expect, test } from "bun:test";
import { decodeDevice, decodeDeviceList } from "../../src/internal/decode-device.js";
import { getCapabilityValue } from "../../src/capabilities.js";

test("projects a synthetic device map with capability states", async () => {
  const fixture = new URL("../../fixtures/devices/synthetic-list.json", import.meta.url);
  const wire: unknown = await Bun.file(fixture).json();
  const [device] = decodeDeviceList(wire);
  if (!device) throw new Error("Missing fixture device");
  expect(device).toMatchObject({
    id: "fake-device-123",
    name: "Example lamp",
    class: "light",
    zone: "fake-zone-456",
    note: null,
    capabilities: ["onoff", "dim", "light_mode", "vendor.custom#fake-device-123"],
  });
  expect(getCapabilityValue(device, "onoff")).toBe(true);
  expect(getCapabilityValue(device, "dim")).toBeNull();
  expect(getCapabilityValue(device, "light_mode")).toBe("color");
  expect(device.capabilityStates?.get("onoff")).toEqual({ value: true, setable: true });
  expect(device.capabilityStates?.get("vendor.custom#fake-device-123")?.value).toBeObject();
});

test("preserves raw unknowns and missing values without claiming known types", () => {
  const device = decodeDevice({
    id: "demo",
    capabilitiesObj: {
      onoff: {},
      dim: { value: "new format" },
      light_mode: { value: "future-mode" },
      ["__proto__"]: { value: false },
    },
  });
  expect(device.capabilityStates?.get("onoff")).toEqual({});
  expect(device.capabilityStates?.get("dim")?.value).toBe("new format");
  expect(getCapabilityValue(device, "dim")).toBeUndefined();
  expect(getCapabilityValue(device, "light_mode")).toBeUndefined();
  expect(getCapabilityValue(device, "onoff")).toBeUndefined();
  expect(device.capabilityStates?.get("__proto__")?.value).toBe(false);
  expect(() => decodeDevice({ id: "demo", capabilitiesObj: { dim: { setable: "yes" } } })).toThrow(
    "boolean capability flag",
  );
  expect(() => decodeDevice({ id: "demo", capabilitiesObj: [] })).toThrow("capability state map");
  expect(() => decodeDevice({ id: "demo", capabilitiesObj: { dim: null } })).toThrow(
    "capability state object",
  );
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
    { id: "abc", zone: null },
    { id: "abc", zone: 2 },
    { id: "abc", available: null },
    { id: "abc", available: "false" },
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
