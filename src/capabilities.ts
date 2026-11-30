import type { ReadableCapabilityMap } from "./types/capability.js";
import type { HomeyDevice } from "./types/device.js";

const finiteNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const readBoolean = (value: unknown) => (typeof value === "boolean" ? value : undefined);

type BaseCapabilityId = keyof ReadableCapabilityMap;

const readers: {
  [K in keyof ReadableCapabilityMap]: (value: unknown) => ReadableCapabilityMap[K] | undefined;
} = {
  alarm_battery: readBoolean,
  alarm_contact: readBoolean,
  alarm_motion: readBoolean,
  onoff: readBoolean,
  dim: finiteNumber,
  light_hue: finiteNumber,
  light_saturation: finiteNumber,
  light_temperature: finiteNumber,
  light_mode: (value) => (value === "color" || value === "temperature" ? value : undefined),
  measure_battery: finiteNumber,
  measure_power: finiteNumber,
  measure_temperature: finiteNumber,
  meter_power: finiteNumber,
  target_temperature: finiteNumber,
};

function isBaseCapabilityId(id: string): id is BaseCapabilityId {
  return Object.hasOwn(readers, id);
}

/**
 * Check whether this device response reports the exact capability ID, including custom IDs.
 * The capability list takes precedence; state keys are used only if the list was omitted.
 * A false result means the response provides no evidence of support. No request is made.
 */
export function hasCapability(device: HomeyDevice, id: string): boolean {
  return device.capabilities?.includes(id) ?? device.capabilityStates?.has(id) ?? false;
}

/**
 * Read a standard capability or a dotted sub-capability by its exact reported ID.
 * Null is explicit wire null; undefined means missing or unrecognized.
 */
export function getCapabilityValue<K extends keyof ReadableCapabilityMap>(
  device: HomeyDevice,
  id: K | `${K}.${string}`,
): ReadableCapabilityMap[K] | null | undefined;
export function getCapabilityValue(device: HomeyDevice, id: string) {
  const dot = id.indexOf(".");
  if (dot !== -1 && (dot === id.length - 1 || id.includes("#"))) return undefined;
  const base = dot === -1 ? id : id.slice(0, dot);
  if (!isBaseCapabilityId(base)) return undefined;
  const value = device.capabilityStates?.get(id)?.value;
  return value === null ? null : readers[base](value);
}
