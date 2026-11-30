/** Encode a device ID that can be addressed as one URL path segment. */
export function encodeDeviceId(id: unknown): string | undefined {
  if (typeof id !== "string" || !id.trim() || id === "." || id === "..") return undefined;
  try {
    return encodeURIComponent(id);
  } catch {
    return undefined;
  }
}
