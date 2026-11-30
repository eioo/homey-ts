import { decodeDevice, decodeDeviceList } from "../internal/decode-device.js";
import { getCapabilityValue, hasCapability } from "../capabilities.js";
import type { RequestOptions, Transport } from "../transport.js";
import type { HomeyDevice, HomeyDeviceSnapshot } from "../types/device.js";

export interface DeviceListOptions extends RequestOptions {
  /** Exact, case-sensitive device class. Filtering is local; one GET is sent. */
  readonly class?: string;
}

/** Find devices and obtain handles bound to this Homey. */
export interface DevicesManager {
  /** List devices, normalizing the ID-keyed response to an array. */
  list(options?: DeviceListOptions): Promise<readonly HomeyDevice[]>;
  /** Fetch the device with the given ID. */
  get(id: string, options?: RequestOptions): Promise<HomeyDevice>;
}

const path = "/api/manager/devices/device";

function devicePath(id: string): string {
  if (typeof id !== "string" || !id.trim() || id === "." || id === "..") {
    throw new TypeError("Homey device ID must be non-empty and cannot be a dot segment.");
  }
  try {
    return `${path}/${encodeURIComponent(id)}`;
  } catch {
    throw new TypeError("Homey device ID contains invalid characters.");
  }
}

export function createDevicesManager(transport: Transport): DevicesManager {
  async function read(id: string, options?: RequestOptions) {
    return transport.get(
      "devices.get",
      devicePath(id),
      (data) => {
        const device = decodeDevice(data);
        if (device.id !== id) throw new Error("Homey returned a different device ID.");
        return device;
      },
      options,
    );
  }

  function bind(snapshot: HomeyDeviceSnapshot): HomeyDevice {
    return {
      ...snapshot,
      async get(id, options) {
        return getCapabilityValue(await read(snapshot.id, options), id) ?? null;
      },
      has: (id) => hasCapability(snapshot, id),
      async set(...[id, value, options]) {
        const valid =
          id === "onoff"
            ? typeof value === "boolean"
            : id === "light_mode"
              ? value === "color" || value === "temperature"
              : (id === "dim" ||
                  id === "light_hue" ||
                  id === "light_saturation" ||
                  id === "light_temperature") &&
                typeof value === "number" &&
                Number.isFinite(value) &&
                value >= 0 &&
                value <= 1;
        if (!valid) throw new TypeError("Invalid value or unsupported light capability ID.");
        if (snapshot.capabilities !== undefined && !hasCapability(snapshot, id)) {
          throw new TypeError("The device snapshot does not report this capability.");
        }
        if (snapshot.capabilityStates?.get(id)?.setable === false) {
          throw new TypeError("The device snapshot reports this capability is not writable.");
        }
        return transport.putCapability(
          `${devicePath(snapshot.id)}/capability/${encodeURIComponent(id)}`,
          value,
          options,
        );
      },
    };
  }

  return {
    async list(options) {
      const snapshots = await transport.get("devices.list", path, decodeDeviceList, options);
      return snapshots
        .filter((device) => options?.class === undefined || device.class === options.class)
        .map(bind);
    },
    async get(id, options) {
      return bind(await read(id, options));
    },
  };
}
