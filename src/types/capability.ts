/** Reviewed standard capability values. Does not imply device support or writability. */
export interface ReadableCapabilityMap {
  alarm_battery: boolean;
  alarm_contact: boolean;
  alarm_motion: boolean;
  onoff: boolean;
  dim: number;
  light_hue: number;
  light_saturation: number;
  light_temperature: number;
  light_mode: "color" | "temperature";
  measure_battery: number;
  measure_power: number;
  measure_temperature: number;
  meter_power: number;
  target_temperature: number;
}

export interface HomeyCapabilityState {
  /** Raw value. Narrow custom values before use. A missing value differs from null. */
  readonly value?: unknown;
  readonly getable?: boolean;
  readonly setable?: boolean;
}
