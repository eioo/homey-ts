// Reviewed route facts, not a generated SDK contract. See docs/api-evidence.md.
export const operations = {
  "devices.list": { manager: "devices", operationId: "getDevices", path: "/device" },
  "devices.get": { manager: "devices", operationId: "getDevice", path: "/device/:id" },
  "zones.list": { manager: "zones", operationId: "getZones", path: "/zone" },
} as const;

export type Operation = keyof typeof operations;

export function isOperation(value: string): value is Operation {
  return Object.hasOwn(operations, value);
}

export function route(operation: Operation, id?: string): string {
  const { manager, path } = operations[operation];
  if (operation !== "devices.get") return `/api/manager/${manager}${path}`;
  if (!id || !id.trim() || id === "." || id === "..") {
    throw new Error("HOMEY_DEVICE_ID must identify a specific device (no dot segments).");
  }
  try {
    return `/api/manager/${manager}${path.replace(":id", encodeURIComponent(id))}`;
  } catch {
    throw new Error("HOMEY_DEVICE_ID contains invalid characters.");
  }
}
