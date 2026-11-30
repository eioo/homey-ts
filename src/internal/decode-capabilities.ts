import type { HomeyCapabilityState } from "../types/capability.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFlag(entry: Record<string, unknown>, key: "getable" | "setable") {
  if (!Object.hasOwn(entry, key)) return undefined;
  const value = entry[key];
  if (typeof value !== "boolean")
    throw new Error("Invalid device response: expected boolean capability flag.");
  return value;
}

export function decodeCapabilityStates(value: unknown): ReadonlyMap<string, HomeyCapabilityState> {
  if (!isObject(value))
    throw new Error("Invalid device response: expected a capability state map.");
  const states = new Map<string, HomeyCapabilityState>();
  for (const [id, entry] of Object.entries(value)) {
    if (!isObject(entry))
      throw new Error("Invalid device response: expected a capability state object.");
    const getable = readFlag(entry, "getable");
    const setable = readFlag(entry, "setable");
    states.set(id, {
      ...(Object.hasOwn(entry, "value") ? { value: entry.value } : {}),
      ...(getable === undefined ? {} : { getable }),
      ...(setable === undefined ? {} : { setable }),
    });
  }
  return states;
}
