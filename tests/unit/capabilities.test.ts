import { expect, test } from "bun:test";
import { getCapabilityValue } from "../../src/index.js";
import { decodeDevice } from "../../src/internal/decode-device.js";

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
