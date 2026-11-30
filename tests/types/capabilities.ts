import { getCapabilityValue, isReadableCapabilityId } from "../../src/index.js";
import type { HomeyDevice, ReadableCapabilityId, ReadableCapabilityMap } from "../../src/index.js";

export function testTypes(device: HomeyDevice) {
  const on: boolean | null | undefined = getCapabilityValue(device, "onoff");
  const dim: number | null | undefined = getCapabilityValue(device, "dim");
  const mode: "color" | "temperature" | null | undefined = getCapabilityValue(device, "light_mode");
  const motion: boolean | null | undefined = getCapabilityValue(device, "alarm_motion.hall");
  const exported: number | null | undefined = getCapabilityValue(device, "meter_power.exported");
  // @ts-expect-error A known boolean capability cannot be read as a number.
  const wrong: number | null | undefined = getCapabilityValue(device, "onoff");
  // @ts-expect-error A dotted boolean capability still cannot be read as a number.
  const wrongSub: number | null | undefined = getCapabilityValue(device, "alarm_motion.hall");
  // @ts-expect-error Custom IDs use capabilityStates instead of the typed helper.
  getCapabilityValue(device, "custom.example");
  // @ts-expect-error An unreviewed value is unknown until narrowed.
  const custom: string = device.capabilityStates?.get("custom.example")?.value;
  return { on, dim, mode, motion, exported, wrong, wrongSub, custom };
}

export function readDiscovered(device: HomeyDevice, id: string) {
  // @ts-expect-error A raw ID needs narrowing before use with the typed helper.
  getCapabilityValue(device, id);
  if (!isReadableCapabilityId(id)) return device.capabilityStates?.get(id)?.value;
  const known: ReadableCapabilityId = id;
  const value: ReadableCapabilityMap[keyof ReadableCapabilityMap] | null | undefined =
    getCapabilityValue(device, known);
  return value;
}

export function readModes(device: HomeyDevice) {
  const thermostat: "auto" | "heat" | "cool" | "off" | null | undefined = getCapabilityValue(
    device,
    "thermostat_mode.upstairs",
  );
  const blinds: "up" | "idle" | "down" | null | undefined = getCapabilityValue(
    device,
    "windowcoverings_state",
  );
  // @ts-expect-error A mode does not return a number.
  const wrong: number | null | undefined = getCapabilityValue(device, "thermostat_mode");
  return { thermostat, blinds, wrong };
}
