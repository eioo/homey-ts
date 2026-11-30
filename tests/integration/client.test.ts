import { expect, test } from "bun:test";
import { Homey, HomeyError } from "../../src/index.js";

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

test("rejects an unaddressable device even when class filtering would exclude it", async () => {
  for (const id of [".", "..", String.fromCharCode(0xd800)]) {
    const homey = new Homey({
      ...config,
      fetch: async () => Response.json({ light: { id: "light", class: "light" }, [id]: { id } }),
    });
    await expect(homey.devices.list({ class: "light" })).rejects.toMatchObject({
      operation: "devices.list",
      details: { kind: "invalid-response", status: 200 },
    });
  }
});

test("lists and refreshes a device whose ID needs path encoding", async () => {
  const id = "démo/part?#";
  const wire = { id, capabilitiesObj: { onoff: { value: true } } };
  const requests: string[] = [];
  const homey = new Homey({
    ...config,
    async fetch(url) {
      requests.push(url.pathname);
      return Response.json(requests.length === 1 ? { [id]: wire } : wire);
    },
  });
  const [device] = await homey.devices.list();
  expect(device?.id).toBe(id);
  expect(await device?.get("onoff")).toBe(true);
  expect(requests).toEqual([
    "/api/manager/devices/device",
    "/api/manager/devices/device/d%C3%A9mo%2Fpart%3F%23",
  ]);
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
  const readings = [
    device.peek("onoff"),
    device.peek("dim"),
    device.peek("measure_temperature.inside"),
  ];
  expect(readings).toEqual([false, null, 21]);
  expect(device.has("dim")).toBe(true);
  expect(device.has("light_hue")).toBe(false);
  expect(device.has("vendor.reading#demo")).toBe(true);
  expect(device.peekCustom("vendor.reading#demo")).toEqual({ sample: 4 });
  expect(requests).toEqual(["/api/manager/devices/device/demo-dimmer"]);
});

test("rejects invalid keys from dynamically supplied catalogs without making a request", () => {
  const fetch = () => {
    throw new Error("Constructor must not fetch.");
  };
  for (const id of ["demo.mode", "_demo", "Demo", "demo-x", "1demo", "", "é", "demo\n"]) {
    const catalog: Record<string, "number" | "boolean"> = { demo: "number", [id]: "boolean" };
    expect(() => new Homey({ ...config, fetch }, catalog)).toThrow(/catalog keys/);
  }
});

test("local catalog validates reads while custom reads preserve raw values", async () => {
  let calls = 0;
  const id = "demo";
  const homey = new Homey(
    {
      ...config,
      async fetch(url, init) {
        calls++;
        expect(init.method).toBe("GET");
        const data = {
          id,
          capabilitiesObj: {
            "demo_mode.main": { value: calls === 1 ? "low" : "high" },
            "demo_mode.other": { value: "unlisted" },
            "demo_mode.empty": { value: null },
            demo_alarm: { value: false },
            demo_count: { value: 0 },
            demo_label: { value: "" },
            onoff: { value: true },
            "vendor.reading#demo": { value: { count: calls } },
          },
        };
        return Response.json(url.pathname.endsWith("/device") ? { [id]: data } : data);
      },
    },
    {
      demo_mode: ["low", "high"],
      demo_alarm: "boolean",
      demo_count: "number",
      demo_label: "string",
      onoff: "string",
    },
  );
  const [device] = await homey.devices.list();
  if (!device) throw new Error("Expected a device from the fixture.");
  expect(device.peek("demo_mode.main")).toBe("low");
  expect(device.peek("demo_mode.other")).toBeUndefined();
  expect(device.peek("demo_mode.empty")).toBeNull();
  expect(device.peek("demo_alarm")).toBe(false);
  expect(device.peek("demo_count")).toBe(0);
  expect(device.peek("demo_label")).toBe("");
  expect(device.peek("onoff")).toBe(true);
  expect(device.peekCustom("demo_mode.other")).toBe("unlisted");
  expect(device.peekCustom("demo_mode.empty")).toBeNull();
  expect(device.peekCustom("missing")).toBeUndefined();
  expect(calls).toBe(1);
  expect(await device.get("demo_mode.main")).toBe("high");
  expect(await device.getCustom("vendor.reading#demo")).toEqual({ count: 3 });
  expect(await device.getCustom("missing")).toBeNull();
  expect(device.peekCustom("vendor.reading#demo")).toEqual({ count: 1 });
  expect(device.peek("demo_mode.main")).toBe("low");
  expect(calls).toBe(4);
});

test("capability presence uses exact IDs and an explicit list wins over state keys", async () => {
  const capabilitiesObj = { "dim.secondary": { value: 0.5 }, "vendor.custom#demo": {} };
  const homey = new Homey({
    ...config,
    async fetch() {
      return Response.json({
        fallback: { id: "fallback", capabilitiesObj },
        empty: { id: "empty", capabilities: [], capabilitiesObj },
      });
    },
  });
  const [fallback, empty] = await homey.devices.list();
  expect(fallback?.capabilities).toEqual(["dim.secondary", "vendor.custom#demo"]);
  expect(fallback?.has("dim")).toBe(false);
  expect(fallback?.has("dim.secondary")).toBe(true);
  expect(empty?.capabilities).toEqual([]);
  expect(empty?.has("dim.secondary")).toBe(false);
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
