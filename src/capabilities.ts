import type {
  ReadableCapabilityId,
  ReadableCapabilityMap,
  WritableLightCapabilityMap,
} from "./types/capability.js";
import type { HomeyDeviceSnapshot } from "./types/device.js";

const finiteNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const readBoolean = (value: unknown) => (typeof value === "boolean" ? value : undefined);

type BaseCapabilityId = keyof ReadableCapabilityMap;

const readers: {
  [K in keyof ReadableCapabilityMap]: (value: unknown) => ReadableCapabilityMap[K] | undefined;
} = {
  alarm_battery: readBoolean,
  alarm_co: readBoolean,
  alarm_contact: readBoolean,
  alarm_motion: readBoolean,
  alarm_safety: readBoolean,
  alarm_smoke: readBoolean,
  alarm_stuck: readBoolean,
  alarm_water: readBoolean,
  onoff: readBoolean,
  dim: finiteNumber,
  light_hue: finiteNumber,
  light_saturation: finiteNumber,
  light_temperature: finiteNumber,
  light_mode: (value) => (value === "color" || value === "temperature" ? value : undefined),
  measure_battery: finiteNumber,
  measure_co2: finiteNumber,
  measure_humidity: finiteNumber,
  measure_luminance: finiteNumber,
  measure_power: finiteNumber,
  measure_temperature: finiteNumber,
  meter_power: finiteNumber,
  target_temperature: finiteNumber,
  thermostat_mode: (value) =>
    value === "auto" || value === "heat" || value === "cool" || value === "off" ? value : undefined,
  windowcoverings_state: (value) =>
    value === "up" || value === "idle" || value === "down" ? value : undefined,
};

function getBaseCapabilityId(id: string): BaseCapabilityId | undefined {
  const dot = id.indexOf(".");
  if (dot !== -1 && (dot === id.length - 1 || id.includes("#"))) return undefined;
  const base = dot === -1 ? id : id.slice(0, dot);
  return Object.hasOwn(readers, base) ? (base as BaseCapabilityId) : undefined;
}

/**
 * Enumerate exact IDs from this device response, including custom IDs.
 * Use state keys only when the capability list was omitted. No request is made.
 */
export function getCapabilityIds(device: HomeyDeviceSnapshot): readonly string[] {
  return [...(device.capabilities ?? device.capabilityStates?.keys() ?? [])];
}

const isUnitNumber = (value: unknown) => typeof value === "number" && value >= 0 && value <= 1;
const writers = {
  onoff: (value: unknown) => readers.onoff(value) !== undefined,
  dim: isUnitNumber,
  light_hue: isUnitNumber,
  light_saturation: isUnitNumber,
  light_temperature: isUnitNumber,
  light_mode: (value: unknown) => readers.light_mode(value) !== undefined,
} satisfies Record<keyof WritableLightCapabilityMap, (value: unknown) => boolean>;

export function isWritableLightValue(
  id: keyof WritableLightCapabilityMap,
  value: unknown,
): boolean {
  return Object.hasOwn(writers, id) && writers[id](value);
}

/**
 * Read a standard capability or a dotted sub-capability by its exact reported ID.
 * Null is explicit wire null; undefined means missing or unrecognized.
 */
export function getCapabilityValue<K extends keyof ReadableCapabilityMap>(
  device: HomeyDeviceSnapshot,
  id: ReadableCapabilityId<K>,
): ReadableCapabilityMap[K] | null | undefined;
export function getCapabilityValue(device: HomeyDeviceSnapshot, id: string) {
  const base = getBaseCapabilityId(id);
  if (base === undefined) return undefined;
  const value = device.capabilityStates?.get(id)?.value;
  return value === null ? null : readers[base](value);
}
