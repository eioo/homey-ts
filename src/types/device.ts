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
  /** Reported IDs, falling back to state keys only if Homey omits its list. */
  readonly capabilities: readonly string[];
  /** Fetch fresh state with one GET. Returns null for missing, null or unrecognized values. Does not update this snapshot. */
  get<K extends keyof ReadableCapabilityMap>(
    id: ReadableCapabilityId<K>,
    options?: RequestOptions,
  ): Promise<ReadableCapabilityMap[K] | null>;
  /** Read this snapshot without a request. Null is explicit; undefined means missing or unrecognized. */
  peek<K extends keyof ReadableCapabilityMap>(
    id: ReadableCapabilityId<K>,
  ): ReadableCapabilityMap[K] | null | undefined;
  /** Write a standard light capability with one PUT. Success means acknowledgement, not physical state confirmation. Does not update this snapshot. */
  set(...args: WritableLightValue): Promise<void>;
  /** Check whether the snapshot reports this exact capability ID. */
  has(id: string): boolean;
}
