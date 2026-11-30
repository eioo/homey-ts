/** Internal projection, not a complete Homey wire or public type. */
export interface DecodedDevice {
  readonly id: string;
  readonly name?: string;
  readonly class?: string;
  readonly note?: string | null;
  readonly capabilities?: readonly string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeOptionalText(
  device: Record<string, unknown>,
  field: "name" | "class",
): string | undefined {
  if (!Object.hasOwn(device, field)) return undefined;
  const value = device[field];
  if (typeof value !== "string")
    throw new Error(`Invalid device response: expected string ${field}.`);
  return value;
}

export function decodeDevice(value: unknown): DecodedDevice {
  if (!isObject(value)) throw new Error("Invalid device response: expected an object.");
  const id = value.id;
  if (!Object.hasOwn(value, "id") || typeof id !== "string" || !id.trim()) {
    throw new Error("Invalid device response: expected a non-empty string ID.");
  }

  const name = decodeOptionalText(value, "name");
  const deviceClass = decodeOptionalText(value, "class");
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

  // Leave unreviewed wire fields, including capabilitiesObj, out of the projection.
  return {
    id,
    ...(name === undefined ? {} : { name }),
    ...(deviceClass === undefined ? {} : { class: deviceClass }),
    ...(note === undefined ? {} : { note }),
    ...(capabilities === undefined ? {} : { capabilities }),
  };
}

export function decodeDeviceList(value: unknown): readonly DecodedDevice[] {
  if (!isObject(value))
    throw new Error("Invalid device list response: expected an ID-keyed object.");
  return Object.entries(value).map(([key, wire]) => {
    const device = decodeDevice(wire);
    if (device.id !== key)
      throw new Error("Invalid device list response: device ID does not match its key.");
    return device;
  });
}
