import { createDevicesManager } from "./managers/devices.js";
import type { DevicesManager } from "./managers/devices.js";
import { createZonesManager } from "./managers/zones.js";
import type { ZonesManager } from "./managers/zones.js";
import { createTransport } from "./transport.js";
import type { HomeyOptions } from "./transport.js";
import type { CapabilityCatalog } from "./types/capability.js";
import type { CatalogKeys } from "./internal/capability-id.js";

/** Client for the local Homey Web API. Construction makes no network requests. */
export class Homey<const C extends CapabilityCatalog = {}> {
  /** List devices and obtain handles for capability reads and light control. */
  readonly devices: DevicesManager<C>;
  /** List zones and their reported parent IDs. */
  readonly zones: ZonesManager;

  constructor(
    options: HomeyOptions,
    ...[catalog]: [catalog: C & CatalogKeys<NoInfer<C>>] | (keyof C extends never ? [] : never)
  ) {
    const transport = createTransport(options);
    this.devices = createDevicesManager<C>(transport, catalog);
    this.zones = createZonesManager(transport);
  }
}
