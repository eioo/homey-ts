import type { ReadableCapabilityMap } from "./types/capability.js";
import type { HomeyDevice } from "./types/device.js";

const finiteNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const readers: {
  [K in keyof ReadableCapabilityMap]: (value: unknown) => ReadableCapabilityMap[K] | undefined;
} = {
  onoff: (value) => (typeof value === "boolean" ? value : undefined),
  dim: finiteNumber,
  light_hue: finiteNumber,
  light_saturation: finiteNumber,
  light_temperature: finiteNumber,
  light_mode: (value) => (value === "color" || value === "temperature" ? value : undefined),
  measure_temperature: finiteNumber,
};

/** Null is explicit wire null; undefined means missing or not recognized for this ID. */
export function getCapabilityValue<K extends keyof ReadableCapabilityMap>(
  device: HomeyDevice,
  id: K,
): ReadableCapabilityMap[K] | null | undefined {
  if (!Object.hasOwn(readers, id)) return undefined;
  const value = device.capabilityStates?.get(id)?.value;
  return value === null ? null : readers[id](value);
}
