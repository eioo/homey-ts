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
  expect(await homey.devices.list()).toMatchObject([device]);
  expect(await homey.devices.get(id)).toMatchObject(device);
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

test("filters locally and reads fresh state from a listed device", async () => {
  const id = "test/light";
  const light = {
    id,
    class: "light",
    capabilities: ["dim"],
    capabilitiesObj: { dim: { value: 0.2 } },
  };
  const requests: string[] = [];
  const homey = new Homey({
    ...config,
    async fetch(url) {
      requests.push(url.pathname);
      if (requests.length === 1)
        return Response.json({ [id]: light, plug: { id: "plug", class: "socket" } });
      return Response.json({
        ...light,
        capabilitiesObj: { dim: { value: requests.length === 2 ? 0.75 : "unexpected" } },
      });
    },
  });
  const lights = await homey.devices.list({ class: "light" });
  expect(lights.map((device) => device.id)).toEqual([id]);
  const [device] = lights;
  if (!device) throw new Error("Expected light");
  expect(device.has("dim")).toBe(true);
  expect(requests).toEqual(["/api/manager/devices/device"]);
  expect(await device.get("dim")).toBe(0.75);
  expect(await device.get("dim")).toBeNull();
  expect(device.capabilityStates?.get("dim")?.value).toBe(0.2);
  expect(requests.slice(1)).toEqual(Array(2).fill("/api/manager/devices/device/test%2Flight"));
});

test("writes one validated capability per call and surfaces HTTP failures", async () => {
  let writes = 0;
  const homey = new Homey({
    ...config,
    async fetch(url, init) {
      if (init.method === "GET")
        return Response.json({
          id: "demo",
          capabilities: ["dim", "onoff", "light_mode"],
          capabilitiesObj: { onoff: { setable: false }, dim: { value: 0.1 } },
        });
      writes++;
      expect(init.method).toBe("PUT");
      expect(init.redirect).toBe("manual");
      expect(new Headers(init.headers).get("content-type")).toBe("application/json");
      expect(url.pathname).toBe("/api/manager/devices/device/demo/capability/dim");
      expect(init.body).toBe('{"value":0.75}');
      return writes === 1
        ? new Response(null, { status: 204 })
        : new Response("private", { status: 403 });
    },
  });
  const light = await homey.devices.get("demo");
  for (const value of [-1, 1.01, Infinity, NaN])
    await expect(light.set("dim", value)).rejects.toBeInstanceOf(TypeError);
  await expect(light.set("onoff", true)).rejects.toThrow("not writable");
  await expect(light.set("light_hue", 0.5)).rejects.toThrow("does not report");
  expect(writes).toBe(0);
  expect(await light.set("dim", 0.75)).toBeUndefined();
  expect(light.capabilityStates?.get("dim")?.value).toBe(0.1);
  await expect(light.set("dim", 0.75)).rejects.toMatchObject({
    operation: "devices.setCapability",
    details: { kind: "http", status: 403 },
  });
  expect(writes).toBe(2);
});
