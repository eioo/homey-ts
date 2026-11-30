import { decodeDevice, decodeDeviceList } from "../internal/decode-device.js";
import type { RequestOptions, Transport } from "../transport.js";
import type { HomeyDevice } from "../types/device.js";

/** Read-only device operations. */
export interface DevicesManager {
  /** List devices, normalizing the ID-keyed response to an array. */
  list(options?: RequestOptions): Promise<readonly HomeyDevice[]>;
  /** Fetch the device with the given ID. */
  get(id: string, options?: RequestOptions): Promise<HomeyDevice>;
}

const path = "/api/manager/devices/device";

export function createDevicesManager(transport: Transport): DevicesManager {
  return {
    list(options) {
      return transport.get("devices.list", path, decodeDeviceList, options);
    },
    async get(id, options) {
      if (typeof id !== "string" || !id.trim() || id === "." || id === "..") {
        throw new TypeError("Homey device ID must be non-empty and cannot be a dot segment.");
      }
      let segment: string;
      try {
        segment = encodeURIComponent(id);
      } catch {
        throw new TypeError("Homey device ID contains invalid characters.");
      }
      return transport.get(
        "devices.get",
        `${path}/${segment}`,
        (data) => {
          const device = decodeDevice(data);
          if (device.id !== id) throw new Error("Homey returned a different device ID.");
          return device;
        },
        options,
      );
    },
  };
}
