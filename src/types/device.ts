/** Validated read-only device fields. Omitted fields were absent from the response. */
export interface HomeyDevice {
  readonly id: string;
  readonly name?: string;
  readonly class?: string;
  readonly note?: string | null;
  /** Capability IDs, including custom IDs. */
  readonly capabilities?: readonly string[];
  /** Observed capability states, keyed by exact capability ID. */
  readonly capabilityStates?: ReadonlyMap<string, HomeyCapabilityState>;
}
import type { HomeyCapabilityState } from "./capability.js";
