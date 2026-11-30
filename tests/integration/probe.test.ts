import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveCapture } from "../../scripts/discovery/capture.js";
import { maxBodyBytes, requestProbe } from "../../scripts/discovery/http.js";
import type { ProbeFetch } from "../../scripts/discovery/http.js";
import { isRecord, json } from "../../scripts/discovery/json.js";
import { sanitize } from "../../scripts/discovery/sanitize.js";

const env = {
  HOMEY_ADDRESS: "https://homey.example.invalid",
  HOMEY_API_KEY: "test-secret",
  HOMEY_DEVICE_ID: "a/b",
};
const sampleUrl = new URL("../../fixtures/devices/synthetic-list.json", import.meta.url);

test("verify-only CLI never saves or prints response data", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "homey-verify-test-"));
  const preload = join(cwd, "mock.mjs");
  try {
    await writeFile(
      preload,
      `let calls = 0;
globalThis.fetch = async (url, init) => {
  if (++calls !== 1 || url.href !== "https://homey.example.invalid/api/manager/zones/zone" || init.method !== "GET") {
    throw new Error("Unexpected request");
  }
  const status = Number(process.env.MOCK_STATUS);
  return Response.json({ demo: { id: "demo", name: "do not print me" } }, { status });
};`,
    );
    for (const status of [200, 403]) {
      const run = Bun.spawnSync({
        cmd: [
          process.execPath,
          "--no-env-file",
          "--preload",
          preload,
          Bun.fileURLToPath(new URL("../../scripts/probe.ts", import.meta.url)),
          "--operation",
          "zones.list",
          "--live",
          "--verify-only",
        ],
        cwd,
        env: {
          HOMEY_ADDRESS: env.HOMEY_ADDRESS,
          HOMEY_API_KEY: env.HOMEY_API_KEY,
          MOCK_STATUS: String(status),
        },
        timeout: 5_000,
      });
      expect(run.exitCode).toBe(status === 200 ? 0 : 1);
      expect(run.stderr.toString()).toBe("");
      expect(run.stdout.toString().trim()).toBe(
        `zones.list: HTTP ${status}, json, validation ${status === 200 ? "passed" : "failed"}. No capture saved.`,
      );
      expect(await readdir(cwd)).toEqual(["mock.mjs"]);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("mocked GET captures private metadata and reproducible fixtures without raw JSON by default", async () => {
  const responseText = await Bun.file(sampleUrl).text();
  const fetcher: ProbeFetch = async (url, init) => {
    expect(String(url)).toBe(`${env.HOMEY_ADDRESS}/api/manager/devices/device`);
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("manual");
    expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer test-secret");
    expect(headers.get("content-type")).toBeNull();
    return new Response(responseText, {
      headers: { "content-type": "application/json", "set-cookie": "absolutely-private" },
    });
  };
  const result = await requestProbe("devices.list", env, 1000, fetcher);
  expect(result).toMatchObject({
    status: 200,
    contentType: "application/json",
    bytesRead: Buffer.byteLength(responseText),
    body: { kind: "json" },
  });

  const root = await mkdtemp(join(tmpdir(), "homey-probe-test-"));
  try {
    const first = await saveCapture(result, false, root);
    const second = await saveCapture(result, true, root);
    expect((await readdir(first)).sort()).toEqual(["fixture.json", "metadata.json"]);
    const fixture = await Bun.file(join(first, "fixture.json")).text();
    expect(await Bun.file(join(second, "fixture.json")).text()).toBe(fixture);
    expect(JSON.parse(await Bun.file(join(second, "response.local.json")).text())).toEqual(
      JSON.parse(responseText),
    );
    const metadata = await Bun.file(join(first, "metadata.json")).text();
    expect(metadata).not.toContain("absolutely-private");
    expect(metadata).not.toContain(env.HOMEY_API_KEY);
    if (process.platform !== "win32")
      expect((await stat(join(second, "response.local.json"))).mode & 0o777).toBe(0o600);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("sanitizer preserves nulls, missing values, containers, and references without exposing identifiers", async () => {
  const raw: unknown = JSON.parse(await Bun.file(sampleUrl).text());
  if (!isRecord(raw)) throw new Error("Invalid synthetic fixture");
  const get = raw["fake-device-123"];
  const seed = new Uint8Array(32);
  const list = sanitize("devices.list", raw, seed);
  const item = sanitize("devices.get", get, seed);
  if (
    !isRecord(list) ||
    !isRecord(item) ||
    typeof item.id !== "string" ||
    typeof item.zone !== "string" ||
    !isRecord(item.capabilitiesObj)
  )
    throw new Error("Invalid sanitized shape");
  expect(list[item.id]).toEqual(item);
  expect(sanitize("zones.list", { "fake-zone-456": { id: "fake-zone-456" } }, seed)).toEqual({
    [item.zone]: { id: item.zone },
  });
  expect(item).toMatchObject({ name: "redacted", class: "light", note: null });
  expect(item).not.toHaveProperty("settings");
  expect(item.capabilitiesObj.dim).toEqual({ type: "number", value: null });
  expect(item.capabilitiesObj.onoff).toEqual({ setable: true, value: false });
  expect(item.capabilitiesObj.light_mode).toEqual({ value: "color" });
  const custom = Object.entries(item.capabilitiesObj).find(([key]) => key.startsWith("custom-"));
  expect(custom).toBeDefined();
  if (!custom || !isRecord(custom[1]) || !isRecord(custom[1].value))
    throw new Error("Missing custom shape");
  expect(custom[1].id).toBe(custom[0]);
  expect(item.capabilities).toContain(custom[0]);
  expect(Object.values(custom[1].value)).toEqual([[null, "redacted", false, 0]]);
  for (const privateValue of [
    "fake-device-123",
    "fake-zone-456",
    "vendor.custom",
    "example.invalid",
    "Example lamp",
  ])
    expect(json(list)).not.toContain(privateValue);
});

test("status, redirect, empty, malformed and oversized bodies are captured distinctly", async () => {
  const cases = [
    [new Response('{"error":"unauthorized"}', { status: 401 }), 401, "json"],
    [
      new Response("", { status: 302, headers: { location: "https://elsewhere.invalid" } }),
      302,
      "redirect",
    ],
    [new Response(null, { status: 204 }), 204, "empty"],
    [new Response("{broken"), 200, "invalid-json"],
    [new Response(new Uint8Array(maxBodyBytes + 1)), 200, "too-large"],
  ] as const;
  for (const [response, status, kind] of cases) {
    let calls = 0;
    const actual = await requestProbe("zones.list", env, 1000, async () => {
      calls++;
      return response;
    });
    expect(actual).toMatchObject({ status, body: { kind } });
    expect(calls).toBe(1);
  }
});

test("configuration fails closed and network errors hide underlying details", async () => {
  const neverFetch: ProbeFetch = async () => {
    throw new Error("UNEXPECTED request");
  };
  for (const address of [
    "http://user@example.invalid",
    "https://example.invalid/path/..",
    "file:///x",
    "https://example.invalid?",
    "https://example.invalid#",
  ]) {
    await expect(
      requestProbe("devices.list", { ...env, HOMEY_ADDRESS: address }, 100, neverFetch),
    ).rejects.toThrow("HOMEY_ADDRESS");
  }
  await expect(
    requestProbe("devices.list", { ...env, HOMEY_API_KEY: "" }, 100, neverFetch),
  ).rejects.toThrow("HOMEY_API_KEY");
  await expect(requestProbe("devices.list", env, 100, neverFetch)).rejects.toThrow(
    /^Probe network request failed/,
  );
});

test("timeout covers both response headers and streamed body", async () => {
  const aborting = (signal: AbortSignal | null | undefined, abort: () => void) => {
    if (!signal) throw new Error("Missing timeout signal");
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  };
  await expect(
    requestProbe(
      "devices.list",
      env,
      10,
      async (_url, init) =>
        new Promise((_resolve, reject) => {
          aborting(init?.signal, () => reject(new Error("aborted")));
        }),
    ),
  ).rejects.toThrow("timed out before headers");
  const body = await requestProbe(
    "devices.list",
    env,
    10,
    async (_url, init) =>
      new Response(
        new ReadableStream({
          start(controller) {
            aborting(init?.signal, () => controller.error(new Error("aborted")));
          },
        }),
      ),
  );
  expect(body).toMatchObject({ status: 200, body: { kind: "timeout" } });
});
