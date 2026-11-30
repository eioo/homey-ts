import { route } from "../../scripts/discovery/operations.js";
import type { ProbeResult } from "../../scripts/discovery/http.js";

route("devices.list");
route("devices.get", "device-id");
// @ts-expect-error The allowlist has no state-changing operations.
route("devices.delete");

export function checkUnknown(result: ProbeResult) {
  // @ts-expect-error Capture bodies must be narrowed to the JSON case first.
  void result.body.value;
  if (result.body.kind !== "json") return;
  const wire: unknown = result.body.value;
  // @ts-expect-error Parsed JSON is not a trusted device contract.
  const device: { id: string } = wire;
  return device;
}
