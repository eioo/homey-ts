import { createDevicesManager } from "./managers/devices.js";
import type { DevicesManager } from "./managers/devices.js";
import { createZonesManager } from "./managers/zones.js";
import type { ZonesManager } from "./managers/zones.js";
import { createTransport } from "./transport.js";
import type { HomeyOptions } from "./transport.js";

/** Client for the local Homey Web API. Construction makes no network requests. */
export class Homey {
  /** List devices and obtain handles for capability reads and light control. */
  readonly devices: DevicesManager;
  /** List zones and their reported parent IDs. */
  readonly zones: ZonesManager;

  constructor(options: HomeyOptions) {
    const transport = createTransport(options);
    this.devices = createDevicesManager(transport);
    this.zones = createZonesManager(transport);
  }
}
