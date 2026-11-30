import type { RequestOptions } from "../transport.js";

/** Reviewed subset of Homey's standard capability values. Does not imply device support or writability. */
export interface ReadableCapabilityMap {
  alarm_battery: boolean;
  alarm_co: boolean;
  alarm_contact: boolean;
  alarm_motion: boolean;
  alarm_safety: boolean;
  alarm_smoke: boolean;
  alarm_stuck: boolean;
  alarm_water: boolean;
  onoff: boolean;
  dim: number;
  light_hue: number;
  light_saturation: number;
  light_temperature: number;
  light_mode: "color" | "temperature";
  measure_battery: number;
  measure_co2: number;
  measure_humidity: number;
  measure_luminance: number;
  measure_power: number;
  measure_temperature: number;
  meter_power: number;
  target_temperature: number;
  thermostat_mode: "auto" | "heat" | "cool" | "off";
  windowcoverings_state: "up" | "idle" | "down";
}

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
