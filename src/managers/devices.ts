import { decodeDevice, decodeDeviceList } from "../internal/decode-device.js";
import {
  createCapabilityReader,
  getCapabilityIds,
  isWritableLightValue,
  readRawCapability,
} from "../capabilities.js";
import type { RequestOptions, Transport } from "../transport.js";
import type { HomeyDevice, HomeyDeviceSnapshot } from "../types/device.js";
import type { CapabilityCatalog } from "../types/capability.js";

export interface DeviceListOptions extends RequestOptions {
  /** Exact, case-sensitive device class. Filtering is local; one GET is sent. */
  readonly class?: string;
}

/** Find devices and obtain handles bound to this Homey. */
export interface DevicesManager<C extends CapabilityCatalog = {}> {
  /** List devices, normalizing the ID-keyed response to an array. */
  list(options?: DeviceListOptions): Promise<readonly HomeyDevice<C>[]>;
  /** Fetch the device with the given ID. */
  get(id: string, options?: RequestOptions): Promise<HomeyDevice<C>>;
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

export function createDevicesManager<C extends CapabilityCatalog>(
  transport: Transport,
  catalog?: C,
): DevicesManager<C> {
  const readCapability = createCapabilityReader(catalog);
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

  function bind(snapshot: HomeyDeviceSnapshot): HomeyDevice<C> {
    const capabilities = Object.freeze(getCapabilityIds(snapshot));
    const has = (id: string) => capabilities.includes(id);
    return {
      ...snapshot,
      capabilities,
      async get(id, options) {
        return readCapability(await read(snapshot.id, options), id) ?? null;
      },
      peek: (id) => readCapability(snapshot, id),
      async getCustom(id, options) {
        return readRawCapability(await read(snapshot.id, options), id) ?? null;
      },
      peekCustom: (id) => readRawCapability(snapshot, id),
      has,
      async set(...[id, value, options]) {
        if (!isWritableLightValue(id, value)) {
          throw new TypeError("Invalid value or unsupported light capability ID.");
        }
        if (snapshot.capabilities !== undefined && !has(id)) {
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
