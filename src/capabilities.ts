import type {
  CapabilityBase,
  CapabilityCatalog,
  CapabilityValue,
  WritableLightCapabilityMap,
} from "./types/capability.js";
import type { HomeyDeviceSnapshot } from "./types/device.js";
import { isCapabilityBaseId } from "./internal/capability-id.js";

const finiteNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const readBoolean = (value: unknown) => (typeof value === "boolean" ? value : undefined);

const readers = {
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
  light_mode: (value: unknown) =>
    value === "color" || value === "temperature" ? value : undefined,
  measure_battery: finiteNumber,
  measure_co2: finiteNumber,
  measure_humidity: finiteNumber,
  measure_luminance: finiteNumber,
  measure_power: finiteNumber,
  measure_temperature: finiteNumber,
  meter_power: finiteNumber,
  target_temperature: finiteNumber,
  thermostat_mode: (value: unknown) =>
    value === "auto" || value === "heat" || value === "cool" || value === "off" ? value : undefined,
  windowcoverings_state: (value: unknown) =>
    value === "up" || value === "idle" || value === "down" ? value : undefined,
};

export type DefaultCapabilityValues = {
  [K in keyof typeof readers]: Exclude<ReturnType<(typeof readers)[K]>, undefined>;
};

function getBaseCapabilityId(id: string): string | undefined {
  const dot = id.indexOf(".");
  if (dot !== -1 && (dot === id.length - 1 || id.includes("#"))) return undefined;
  return dot === -1 ? id : id.slice(0, dot);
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

export function readRawCapability(device: HomeyDeviceSnapshot, id: string): unknown {
  return device.capabilityStates?.get(id)?.value;
}

type Reader = (value: unknown) => boolean | number | string | undefined;

function catalogReader(kind: unknown): Reader {
  if (kind === "number") return finiteNumber;
  if (kind === "boolean") return readBoolean;
  if (kind === "string") return (value) => (typeof value === "string" ? value : undefined);
  if (Array.isArray(kind) && Array.from(kind).every((entry) => typeof entry === "string")) {
    const allowed = new Set<unknown>(kind);
    return (value) => (typeof value === "string" && allowed.has(value) ? value : undefined);
  }
  throw new TypeError("Invalid Homey capability catalog descriptor.");
}

export function createCapabilityReader<C extends CapabilityCatalog = {}>(catalog?: C) {
  const byBase = new Map<string, Reader>(Object.entries(readers));
  if (catalog !== undefined) {
    for (const id of Reflect.ownKeys(catalog)) {
      if (typeof id !== "string" || !isCapabilityBaseId(id)) {
        throw new TypeError("Homey capability catalog keys must match [a-z][a-z0-9_]*.");
      }
      if (!byBase.has(id)) byBase.set(id, catalogReader(catalog[id]));
    }
  }

  return function read<K extends CapabilityBase<C>>(
    device: HomeyDeviceSnapshot,
    id: K | `${K}.${string}`,
  ): CapabilityValue<C, K> | null | undefined {
    const base = getBaseCapabilityId(id);
    if (base === undefined) return undefined;
    const reader = byBase.get(base);
    if (!reader) return undefined;
    const value = readRawCapability(device, id);
    if (value === null) return null;
    // Runtime lookup and CapabilityValue both give built-ins precedence over catalog entries.
    return reader(value) as CapabilityValue<C, K> | undefined;
  };
}
