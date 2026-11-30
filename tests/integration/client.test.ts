import { expect, test } from "bun:test";
import { Homey, HomeyError } from "../../src/index.js";

const config = { address: "https://homey.example.invalid", token: "test-only-token" };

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
