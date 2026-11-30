import { expect, test } from "bun:test";
import { createCapabilityReader, getCapabilityIds } from "../../src/capabilities.js";
import { decodeDevice } from "../../src/internal/decode-device.js";

const getCapabilityValue = createCapabilityReader();

test("reads safety and stuck alarms without coercing values", () => {
  const device = decodeDevice({
    id: "demo",
    capabilitiesObj: {
      alarm_safety: { value: false },
      alarm_stuck: { value: "true" },
      "alarm_stuck.motor": { value: true },
    },
  });
  expect(getCapabilityValue(device, "alarm_safety")).toBe(false);
  expect(getCapabilityValue(device, "alarm_stuck")).toBeUndefined();
  expect(getCapabilityValue(device, "alarm_stuck.motor")).toBe(true);
});

test("enumerates reported IDs with the same precedence as the presence check", () => {
  const capabilitiesObj = { "measure_temperature.inside": {}, "vendor.id#demo": {} };
  const wire = { id: "demo", capabilitiesObj };
  const fallback = decodeDevice(wire);
  expect(getCapabilityIds(fallback)).toEqual(["measure_temperature.inside", "vendor.id#demo"]);
  const listed = decodeDevice({ ...wire, capabilities: ["onoff", "dim"] });
  expect(getCapabilityIds(listed)).toEqual(["onoff", "dim"]);
  expect(getCapabilityIds(listed)).not.toBe(listed.capabilities);
  expect(getCapabilityIds(decodeDevice({ ...wire, capabilities: [] }))).toEqual([]);
  expect(getCapabilityIds(decodeDevice({ id: "demo" }))).toEqual([]);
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
