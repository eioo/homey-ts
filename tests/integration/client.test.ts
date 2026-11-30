import { expect, test } from "bun:test";
import {
  getCapabilityIds,
  getCapabilityValue,
  hasCapability,
  Homey,
  HomeyError,
  isReadableCapabilityId,
} from "../../src/index.js";

const config = { address: "https://homey.example.invalid", token: "test-only-token" };

test("client lists zones with one authenticated GET", async () => {
  const wire: unknown = await Bun.file(
    new URL("../../fixtures/zones/synthetic-list.json", import.meta.url),
  ).json();
  let calls = 0;
  const homey = new Homey({
    ...config,
    async fetch(url, init) {
      calls++;
      expect(url.href).toBe(`${config.address}/api/manager/zones/zone`);
      expect(init.method).toBe("GET");
      expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${config.token}`);
      return Response.json(wire);
    },
  });
  expect(calls).toBe(0);
  expect(await homey.zones.list()).toEqual([
    { id: "demo-root", name: "Example root", parent: null },
    { id: "demo-child", name: "Example room", parent: "demo-root" },
  ]);
  expect(calls).toBe(1);
});

test("zone list reports permission and decode failures as zone operations", async () => {
  for (const [response, kind] of [
    [new Response(null, { status: 403 }), "http"],
    [Response.json([]), "invalid-response"],
  ] as const) {
    const homey = new Homey({ ...config, fetch: async () => response });
    await expect(homey.zones.list()).rejects.toMatchObject({
      operation: "zones.list",
      details: { kind, status: response.status },
    });
  }
});

test("client lists and fetches a device through the public API", async () => {
  const id = "fixture-id";
  const device = { id, name: "Demo", capabilities: ["onoff", "custom.example"], note: null };
  const requests: string[] = [];
  const homey = new Homey({
    ...config,
    async fetch(url, init) {
      requests.push(url.pathname);
      expect(init.method).toBe("GET");
      return Response.json(url.pathname.endsWith("/device") ? { [id]: device } : device);
    },
  });
  expect(requests).toEqual([]);
  expect(await homey.devices.list()).toEqual([device]);
  expect(await homey.devices.get(id)).toEqual(device);
  expect(requests).toEqual([
    "/api/manager/devices/device",
    "/api/manager/devices/device/fixture-id",
  ]);
});

test("get encodes path segments and rejects invalid inputs and mismatched IDs", async () => {
  const requests: string[] = [];
  const homey = new Homey({
    ...config,
    async fetch(url) {
      requests.push(url.pathname);
      return Response.json({ id: "different-id" });
    },
  });
  for (const invalid of ["", " ", ".", "..", String.fromCharCode(0xd800)]) {
    await expect(homey.devices.get(invalid)).rejects.toBeInstanceOf(TypeError);
  }
  expect(requests).toEqual([]);
  await expect(homey.devices.get("example/../thing?#")).rejects.toMatchObject({
    operation: "devices.get",
    details: { kind: "invalid-response", status: 200 },
  });
  expect(requests).toEqual(["/api/manager/devices/device/example%2F..%2Fthing%3F%23"]);
  const caller = new AbortController();
  caller.abort();
  await expect(homey.devices.get("never-sent", { signal: caller.signal })).rejects.toBeInstanceOf(
    HomeyError,
  );
  expect(requests).toHaveLength(1);
});

test("reads reported presence and typed or raw values from one device snapshot", async () => {
  const wire: unknown = await Bun.file(
    new URL("../../fixtures/devices/synthetic-get.json", import.meta.url),
  ).json();
  const requests: string[] = [];
  const homey = new Homey({
    ...config,
    async fetch(url, init) {
      requests.push(url.pathname);
      expect(init.method).toBe("GET");
      return Response.json(wire);
    },
  });
  const device = await homey.devices.get("demo-dimmer");
  expect(device.zone).toBe("demo-child");
  expect(device.available).toBe(false);
  const readings = getCapabilityIds(device)
    .filter(isReadableCapabilityId)
    .map((id) => getCapabilityValue(device, id));
  expect(readings).toEqual([false, null, 21]);
  expect(hasCapability(device, "dim")).toBe(true);
  expect(hasCapability(device, "light_hue")).toBe(false);
  expect(device.capabilityStates?.get("vendor.reading#demo")?.value).toEqual({ sample: 4 });
  expect(requests).toEqual(["/api/manager/devices/device/demo-dimmer"]);
});
