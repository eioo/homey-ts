import type { HomeyZone } from "../types/zone.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function decodeZoneList(value: unknown): readonly HomeyZone[] {
  if (!isObject(value)) throw new Error("Invalid zone list response: expected an ID-keyed object.");

  return Object.entries(value).map(([id, zone]) => {
    if (!isObject(zone) || !id.trim() || !Object.hasOwn(zone, "id") || zone.id !== id) {
      throw new Error("Invalid zone list response: expected a zone with an ID matching its key.");
    }

    const name = Object.hasOwn(zone, "name") ? zone.name : undefined;
    if (name !== undefined && typeof name !== "string") {
      throw new Error("Invalid zone list response: expected a string name.");
    }

    const parent = Object.hasOwn(zone, "parent") ? zone.parent : undefined;
    if (parent !== undefined && parent !== null && typeof parent !== "string") {
      throw new Error("Invalid zone list response: expected a string or null parent.");
    }

    return {
      id,
      ...(name === undefined ? {} : { name }),
      ...(parent === undefined ? {} : { parent }),
    };
  });
}
