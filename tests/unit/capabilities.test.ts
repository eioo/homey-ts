import { expect, test } from "bun:test";
import {
  getCapabilityIds,
  getCapabilityValue,
  hasCapability,
  isReadableCapabilityId,
} from "../../src/index.js";
import { decodeDevice } from "../../src/internal/decode-device.js";

test("enumerates reported IDs with the same precedence as the presence check", () => {
  const capabilitiesObj = { "measure_temperature.inside": {}, "vendor.id#demo": {} };
  const wire = { id: "demo", capabilitiesObj };
  const fallback = decodeDevice(wire);
  expect(getCapabilityIds(fallback)).toEqual(["measure_temperature.inside", "vendor.id#demo"]);
  expect(getCapabilityIds(fallback).every((id) => hasCapability(fallback, id))).toBe(true);
  const listed = decodeDevice({ ...wire, capabilities: ["onoff", "dim"] });
  expect(getCapabilityIds(listed)).toEqual(["onoff", "dim"]);
  expect(getCapabilityIds(listed)).not.toBe(listed.capabilities);
  expect(getCapabilityIds(decodeDevice({ ...wire, capabilities: [] }))).toEqual([]);
  expect(getCapabilityIds(decodeDevice({ id: "demo" }))).toEqual([]);
});

test("narrows reported IDs without confusing readable IDs with device support", () => {
  const capabilities = [
    "onoff",
    "measure_humidity.outside",
    "dim.",
    "dim.custom#app",
    "constructor",
    "custom",
  ];
  const device = decodeDevice({ id: "demo", capabilities });
  expect(device.capabilities?.filter(isReadableCapabilityId)).toEqual([
    "onoff",
    "measure_humidity.outside",
  ]);
  expect(isReadableCapabilityId("dim")).toBe(true);
  expect(hasCapability(device, "dim")).toBe(false);
});

test("validates new sensor values and mode literals", () => {
  const device = decodeDevice({
    id: "demo",
    capabilitiesObj: {
      alarm_co: { value: false },
      alarm_smoke: { value: true },
      alarm_water: { value: "false" },
      "measure_humidity.outside": { value: 72 },
      measure_luminance: { value: 0 },
      measure_co2: { value: "450" },
      "thermostat_mode.upstairs": { value: "heat" },
      "thermostat_mode.downstairs": { value: "eco" },
      windowcoverings_state: { value: "idle" },
    },
  });
  expect(getCapabilityValue(device, "alarm_co")).toBe(false);
  expect(getCapabilityValue(device, "alarm_smoke")).toBe(true);
  expect(getCapabilityValue(device, "alarm_water")).toBeUndefined();
  expect(getCapabilityValue(device, "measure_humidity.outside")).toBe(72);
  expect(getCapabilityValue(device, "measure_luminance")).toBe(0);
  expect(getCapabilityValue(device, "measure_co2")).toBeUndefined();
  expect(getCapabilityValue(device, "thermostat_mode.upstairs")).toBe("heat");
  expect(getCapabilityValue(device, "thermostat_mode.downstairs")).toBeUndefined();
  expect(getCapabilityValue(device, "windowcoverings_state")).toBe("idle");
});

test("checks each light's reported capabilities independently of state values", () => {
  const switchOnly = decodeDevice({ id: "switch", class: "light", capabilities: ["onoff"] });
  const dimmable = decodeDevice({
    id: "dimmer",
    class: "light",
    capabilities: ["onoff", "dim"],
    capabilitiesObj: { dim: { value: null, setable: false } },
  });
  expect(hasCapability(switchOnly, "onoff")).toBe(true);
  expect(hasCapability(switchOnly, "dim")).toBe(false);
  expect(hasCapability(dimmable, "dim")).toBe(true);
  expect(hasCapability(dimmable, "light_hue")).toBe(false);
  expect(getCapabilityValue(dimmable, "dim")).toBeNull();
});

test("checks exact keys and falls back to states only when the list is omitted", () => {
  const capabilitiesObj = { "dim.secondary": {}, "vendor.custom#demo": {} };
  const device = decodeDevice({ id: "demo", capabilitiesObj });
  expect(hasCapability(device, "dim.secondary")).toBe(true);
  expect(hasCapability(device, "vendor.custom#demo")).toBe(true);
  expect(hasCapability(device, "dim")).toBe(false);
  expect(
    hasCapability(decodeDevice({ id: "demo", capabilities: [], capabilitiesObj }), "dim.secondary"),
  ).toBe(false);
  expect(hasCapability(decodeDevice({ id: "demo" }), "dim")).toBe(false);
});

test("reads standard alarms, battery, thermostat and energy values", () => {
  const device = decodeDevice({
    id: "demo",
    capabilitiesObj: {
      alarm_battery: { value: false },
      alarm_contact: { value: true },
      alarm_motion: { value: 1 },
      measure_battery: { value: 0 },
      measure_power: { value: -250 },
      meter_power: { value: Infinity },
      target_temperature: { value: 21 },
    },
  });
  expect(getCapabilityValue(device, "alarm_battery")).toBe(false);
  expect(getCapabilityValue(device, "alarm_contact")).toBe(true);
  expect(getCapabilityValue(device, "alarm_motion")).toBeUndefined();
  expect(getCapabilityValue(device, "measure_battery")).toBe(0);
  expect(getCapabilityValue(device, "measure_power")).toBe(-250);
  expect(getCapabilityValue(device, "meter_power")).toBeUndefined();
  expect(getCapabilityValue(device, "target_temperature")).toBe(21);
});

test("uses exact sub-capability keys and does not fall back to the base value", () => {
  const device = decodeDevice({
    id: "demo",
    capabilitiesObj: {
      measure_temperature: { value: 20 },
      "measure_temperature.inside": { value: 21 },
      "measure_temperature.outside": { value: null },
      "measure_temperature.garage": { value: "20" },
      "measure_temperature.": { value: 19 },
      "measure_temperature.custom#app": { value: 5 },
      "meter_power.exported": { value: 42 },
    },
  });
  expect(getCapabilityValue(device, "measure_temperature.inside")).toBe(21);
  expect(getCapabilityValue(device, "measure_temperature.outside")).toBeNull();
  expect(getCapabilityValue(device, "measure_temperature.garage")).toBeUndefined();
  expect(getCapabilityValue(device, "measure_temperature.attic")).toBeUndefined();
  expect(getCapabilityValue(device, "measure_temperature.")).toBeUndefined();
  expect(getCapabilityValue(device, "measure_temperature.custom#app")).toBeUndefined();
  expect(device.capabilityStates?.get("measure_temperature.custom#app")?.value).toBe(5);
  expect(getCapabilityValue(device, "meter_power.exported")).toBe(42);
});
