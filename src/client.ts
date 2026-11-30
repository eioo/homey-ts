import { createDevicesManager } from "./managers/devices.js";
import type { DevicesManager } from "./managers/devices.js";
import { createTransport } from "./transport.js";
import type { HomeyOptions } from "./transport.js";

export class Homey {
  readonly devices: DevicesManager;

  constructor(options: HomeyOptions) {
    this.devices = createDevicesManager(createTransport(options));
  }
}
