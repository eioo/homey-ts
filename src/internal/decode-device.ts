import type { HomeyDeviceSnapshot } from "../types/device.js";
import { decodeCapabilityStates } from "./decode-capabilities.js";
import { encodeDeviceId } from "./device-id.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeOptionalText(
  device: Record<string, unknown>,
  field: "name" | "class" | "zone",
): string | undefined {
  if (!Object.hasOwn(device, field)) return undefined;
  const value = device[field];
  if (typeof value !== "string")
    throw new Error(`Invalid device response: expected string ${field}.`);
  return value;
}

export function decodeDevice(value: unknown): HomeyDeviceSnapshot {
  if (!isObject(value)) throw new Error("Invalid device response: expected an object.");
  const id = value.id;
  if (!Object.hasOwn(value, "id") || typeof id !== "string" || encodeDeviceId(id) === undefined) {
    throw new Error("Invalid device response: expected an ID usable as a path segment.");
  }

  const name = decodeOptionalText(value, "name");
  const deviceClass = decodeOptionalText(value, "class");
  const zone = decodeOptionalText(value, "zone");
  let available: boolean | undefined;
  if (Object.hasOwn(value, "available")) {
    const wire = value.available;
    if (typeof wire !== "boolean") {
      throw new Error("Invalid device response: expected boolean available.");
    }
    available = wire;
  }
  let note: string | null | undefined;
  if (Object.hasOwn(value, "note")) {
    const wire = value.note;
    if (wire !== null && typeof wire !== "string") {
      throw new Error("Invalid device response: expected a string or null note.");
    }
    note = wire;
  }

  let capabilities: string[] | undefined;
  if (Object.hasOwn(value, "capabilities")) {
    const wire = value.capabilities;
    if (!Array.isArray(wire))
      throw new Error("Invalid device response: expected a capability array.");
    capabilities = [];
    for (const entry of wire) {
      const capability: unknown = entry;
      if (typeof capability !== "string") {
        throw new Error("Invalid device response: expected string capability IDs.");
      }
      capabilities.push(capability);
    }
  }

  return {
    id,
    ...(name === undefined ? {} : { name }),
    ...(deviceClass === undefined ? {} : { class: deviceClass }),
    ...(zone === undefined ? {} : { zone }),
    ...(available === undefined ? {} : { available }),
    ...(note === undefined ? {} : { note }),
    ...(capabilities === undefined ? {} : { capabilities }),
    ...(Object.hasOwn(value, "capabilitiesObj")
      ? { capabilityStates: decodeCapabilityStates(value.capabilitiesObj) }
      : {}),
  };
}

export function decodeDeviceList(value: unknown): readonly HomeyDeviceSnapshot[] {
  if (!isObject(value))
    throw new Error("Invalid device list response: expected an ID-keyed object.");
  return Object.entries(value).map(([key, wire]) => {
    const device = decodeDevice(wire);
    if (device.id !== key)
      throw new Error("Invalid device list response: device ID does not match its key.");
    return device;
  });
}
