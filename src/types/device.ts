import type { RequestOptions } from "../transport.js";
import type {
  HomeyCapabilityState,
  ReadableCapabilityId,
  ReadableCapabilityMap,
  WritableLightValue,
} from "./capability.js";

/** Validated read-only device fields. Omitted fields were absent from the response. */
export interface HomeyDeviceSnapshot {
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

/** A device snapshot with methods bound to its Homey connection. */
export interface HomeyDevice extends HomeyDeviceSnapshot {
  /** Fetch fresh state. Returns null for missing, null or unrecognized values. */
  get<K extends keyof ReadableCapabilityMap>(
    id: ReadableCapabilityId<K>,
    options?: RequestOptions,
  ): Promise<ReadableCapabilityMap[K] | null>;
  /** Write a standard light capability. Does not update this snapshot. */
  set(...args: WritableLightValue): Promise<void>;
  /** Check whether the snapshot reports this exact capability ID. */
  has(id: string): boolean;
}
