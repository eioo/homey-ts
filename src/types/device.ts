import type { HomeyCapabilityState } from "./capability.js";

/** Validated read-only device fields. Omitted fields were absent from the response. */
export interface HomeyDevice {
  readonly id: string;
  readonly name?: string;
  readonly class?: string;
  readonly note?: string | null;
  /** Reported zone ID. Match it to `HomeyZone.id`; no lookup is performed. */
  readonly zone?: string;
  /** Availability reported in this response, not a live reachability check. */
  readonly available?: boolean;
  /** Capability IDs, including custom IDs. */
  readonly capabilities?: readonly string[];
  /** Observed capability states, keyed by exact capability ID. */
  readonly capabilityStates?: ReadonlyMap<string, HomeyCapabilityState>;
}
