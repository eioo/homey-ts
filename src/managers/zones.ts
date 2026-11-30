import { decodeZoneList } from "../internal/decode-zone.js";
import type { RequestOptions, Transport } from "../transport.js";
import type { HomeyZone } from "../types/zone.js";

/** Read-only zone operations. */
export interface ZonesManager {
  /** List zones, normalizing the ID-keyed response to an array without resolving parents. */
  list(options?: RequestOptions): Promise<readonly HomeyZone[]>;
}

export function createZonesManager(transport: Transport): ZonesManager {
  return {
    list(options) {
      return transport.get("zones.list", "/api/manager/zones/zone", decodeZoneList, options);
    },
  };
}
