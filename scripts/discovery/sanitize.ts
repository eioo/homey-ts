import { createHmac } from "node:crypto";
import { isRecord } from "./json.js";
import type { Operation } from "./operations.js";

type Json = null | boolean | string | number | Json[] | { [key: string]: Json };

const standard = new Set([
  "onoff",
  "dim",
  "light_hue",
  "light_saturation",
  "light_temperature",
  "light_mode",
  "measure_temperature",
]);
const classes = new Set(["light", "sensor", "socket", "other"]);

export function sanitize(operation: Operation, input: unknown, seed: Uint8Array): Json {
  const alias = (kind: string, value: string) =>
    `${kind}-${createHmac("sha256", seed).update(`${kind}\0${value}`).digest("hex").slice(0, 24)}`;

  const capability = (id: string) => (standard.has(id) ? id : alias("custom", id));

  // Preserve types and structure, not private state or arbitrary text/keys.
  function redact(value: unknown, depth = 0): Json {
    if (depth > 40) throw new Error("Fixture nesting exceeds the sanitizer limit.");
    if (value === null) return null;
    if (typeof value === "string") return "redacted";
    if (typeof value === "number") return 0;
    if (typeof value === "boolean") return false;
    if (Array.isArray(value)) return value.map((item: unknown) => redact(item, depth + 1));
    if (isRecord(value)) {
      return remap(
        value,
        (key) => alias("field", key),
        (item) => redact(item, depth + 1),
      );
    }
    throw new Error("Fixture contains a non-JSON value.");
  }

  function remap(
    record: Record<string, unknown>,
    keyFor: (key: string) => string,
    valueFor: (value: unknown, key: string) => Json,
  ): Json {
    const entries = Object.entries(record).map(([key, value]): [string, Json] => [
      keyFor(key),
      valueFor(value, key),
    ]);
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries);
  }

  function capabilityEntry(value: unknown, id: string): Json {
    if (!isRecord(value)) return redact(value);
    const result: Record<string, Json> = {};
    for (const key of ["id", "type", "getable", "setable", "value", "lastUpdated"]) {
      if (!Object.hasOwn(value, key)) continue;
      const field = value[key];
      if (key === "id" && typeof field === "string") result[key] = capability(field);
      else if (
        key === "type" &&
        (field === "number" || field === "boolean" || field === "string" || field === "enum")
      )
        result[key] = field;
      else if ((key === "getable" || key === "setable") && typeof field === "boolean")
        result[key] = field;
      else if (
        key === "value" &&
        id === "light_mode" &&
        (field === "color" || field === "temperature")
      )
        result[key] = field;
      else result[key] = redact(field);
    }
    return result;
  }

  function item(value: unknown, kind: "device" | "zone"): Json {
    if (!isRecord(value)) return redact(value);
    const fields =
      kind === "device"
        ? [
            "id",
            "name",
            "class",
            "virtualClass",
            "zone",
            "available",
            "ready",
            "note",
            "capabilities",
            "capabilitiesObj",
          ]
        : ["id", "name", "parent", "root"];
    const result: Record<string, Json> = {};
    for (const key of fields) {
      if (!Object.hasOwn(value, key)) continue;
      const field = value[key];
      if (typeof field === "string" && (key === "id" || key === "zone" || key === "parent")) {
        result[key] = alias(key === "id" ? kind : "zone", field);
      } else if (
        (key === "class" || key === "virtualClass") &&
        typeof field === "string" &&
        classes.has(field)
      ) {
        result[key] = field;
      } else if (key === "capabilities" && Array.isArray(field)) {
        result[key] = field.map((id: unknown) =>
          typeof id === "string" ? capability(id) : redact(id),
        );
      } else if (key === "capabilitiesObj" && isRecord(field)) {
        result[key] = remap(field, capability, capabilityEntry);
      } else {
        result[key] = redact(field);
      }
    }
    return result;
  }

  const kind = operation === "zones.list" ? "zone" : "device";
  if (operation === "devices.get") return item(input, kind);
  if (Array.isArray(input)) return input.map((entry: unknown) => item(entry, kind));
  if (isRecord(input))
    return remap(
      input,
      (key) => alias(kind, key),
      (entry) => item(entry, kind),
    );
  return redact(input);
}
