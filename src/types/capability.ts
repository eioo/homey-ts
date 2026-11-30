import type { RequestOptions } from "../transport.js";
import type { DefaultCapabilityValues } from "../capabilities.js";

/** Reviewed subset of Homey's standard capability values. Does not imply device support or writability. */
export type ReadableCapabilityMap = DefaultCapabilityValues;

/** Optional catalog of additional read types keyed by undotted base IDs (`[a-z][a-z0-9_]*`). Arrays describe enum literals. */
export type CapabilityCatalog = Readonly<
  Record<string, "boolean" | "number" | "string" | readonly string[]>
>;

/** Convert a catalog descriptor to its TypeScript value type. */
export type CatalogValue<T> = T extends "boolean"
  ? boolean
  : T extends "number"
    ? number
    : T extends "string"
      ? string
      : T extends readonly string[]
        ? T[number]
        : never;

/** Base IDs available from the default and local read catalogs. */
export type CapabilityBase<C extends CapabilityCatalog> =
  | keyof ReadableCapabilityMap
  | (string extends keyof C ? never : Extract<keyof C, string>);

/** Value type for a base ID. Default definitions take precedence. */
export type CapabilityValue<
  C extends CapabilityCatalog,
  K extends CapabilityBase<C>,
> = K extends keyof ReadableCapabilityMap
  ? ReadableCapabilityMap[K]
  : K extends keyof C
    ? CatalogValue<C[K]>
    : never;

/** Reviewed light capability writes. Actual device support is checked separately. */
export type WritableLightCapabilityMap = Pick<
  ReadableCapabilityMap,
  "onoff" | "dim" | "light_hue" | "light_saturation" | "light_temperature" | "light_mode"
>;

/** Correlated capability ID and value for a light write. */
export type WritableLightValue = {
  [K in keyof WritableLightCapabilityMap]: [
    id: K,
    value: WritableLightCapabilityMap[K],
    options?: RequestOptions,
  ];
}[keyof WritableLightCapabilityMap];

/** A reviewed base ID or its dotted form. Runtime lookup also checks the suffix. */
export type ReadableCapabilityId<
  K extends keyof ReadableCapabilityMap = keyof ReadableCapabilityMap,
> = K | `${K}.${string}`;

export interface HomeyCapabilityState {
  /** Raw value. Narrow custom values before use. A missing value differs from null. */
  readonly value?: unknown;
  readonly getable?: boolean;
  readonly setable?: boolean;
}
