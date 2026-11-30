import { createDevicesManager } from "./managers/devices.js";
import type { DevicesManager } from "./managers/devices.js";
import { createTransport } from "./transport.js";
import type { HomeyOptions } from "./transport.js";

/** Read-only client for the local Homey Web API. Construction makes no network requests. */
export class Homey {
  /** Read devices and their reported capability states. */
  readonly devices: DevicesManager;

  constructor(options: HomeyOptions) {
    this.devices = createDevicesManager(createTransport(options));
  }
}
