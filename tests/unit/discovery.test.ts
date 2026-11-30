import { expect, test } from "bun:test";
import { route } from "../../scripts/discovery/operations.js";
import { parseProbeArgs, verifyProbeResponse } from "../../scripts/probe.js";
import { generateInventory } from "../../scripts/generate.js";

test("CLI requires a selected allowlisted operation and explicit live opt-in", () => {
  expect(parseProbeArgs([])).toEqual({ kind: "list" });
  expect(parseProbeArgs(["--operation", "zones.list"])).toEqual({
    kind: "probe",
    operation: "zones.list",
    timeoutMs: 10_000,
    live: false,
    raw: false,
    verifyOnly: false,
  });
  expect(
    parseProbeArgs(["--operation=devices.get", "--live", "--raw", "--timeout-ms=50"]),
  ).toMatchObject({ live: true, raw: true, timeoutMs: 50 });
  expect(parseProbeArgs(["--operation=zones.list", "--live", "--verify-only"])).toMatchObject({
    live: true,
    verifyOnly: true,
  });
  for (const args of [
    ["--live"],
    ["--operation=devices.delete", "--live"],
    ["--operation=__proto__"],
    ["--operation=devices.get", "--timeout-ms=0"],
    ["--operation=devices.get", "--raw"],
    ["--operation=zones.list", "--verify-only"],
    ["--operation=zones.list", "--live", "--verify-only", "--raw"],
  ]) {
    expect(() => parseProbeArgs(args)).toThrow();
  }
});

test("verification checks status, body shape, and the requested device identity", () => {
  const base = { status: 200, contentType: null, bytesRead: 0, elapsedMs: 0 };
  const json = (value: unknown) => ({ kind: "json", value }) as const;
  expect(verifyProbeResponse({ ...base, operation: "zones.list", body: json({}) })).toBe(true);
  expect(verifyProbeResponse({ ...base, operation: "zones.list", body: json([]) })).toBe(false);
  expect(
    verifyProbeResponse({ ...base, status: 403, operation: "zones.list", body: json({}) }),
  ).toBe(false);
  expect(verifyProbeResponse({ ...base, operation: "devices.list", body: { kind: "empty" } })).toBe(
    false,
  );
  expect(
    verifyProbeResponse({
      ...base,
      operation: "devices.list",
      body: json({ demo: { id: "demo" } }),
    }),
  ).toBe(true);
  const device = { ...base, operation: "devices.get", body: json({ id: "demo" }) } as const;
  expect(verifyProbeResponse(device, "demo")).toBe(true);
  expect(verifyProbeResponse(device, "other")).toBe(false);
});

test("device id is exactly one encoded path segment", () => {
  expect(route("devices.get", "a/b?c#d%")).toBe("/api/manager/devices/device/a%2Fb%3Fc%23d%25");
  for (const id of ["", "  ", ".", ".."])
    expect(() => route("devices.get", id)).toThrow("HOMEY_DEVICE_ID");
});

test("generator inventories a synthetic schema deterministically and rejects drift", () => {
  const operation = (path: string, scope: string) => ({
    method: "get",
    path,
    private: false,
    scopes: [scope],
    parameters: {},
  });
  const devices = {
    id: "devices",
    operations: {
      getDevices: operation("/device", "homey.device.readonly"),
      getDevice: {
        ...operation("/device/:id", "homey.device.readonly"),
        parameters: { id: { in: "path", type: "string", required: true } },
      },
    },
  };
  const zones = {
    id: "zones",
    operations: { getZones: operation("/zone", "homey.zone.readonly") },
  };
  const original = generateInventory({ managers: { devices, zones } }, "synthetic");
  expect(generateInventory({ managers: { zones, devices } }, "synthetic")).toBe(original);
  expect(original).toContain('"path": "/api/manager/devices/device/:id"');
  devices.operations.getDevice.method = "put";
  expect(() => generateInventory({ managers: { devices, zones } }, "synthetic")).toThrow(
    "devices.get",
  );
});
