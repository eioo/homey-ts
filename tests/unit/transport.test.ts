import { expect, test } from "bun:test";
import { HomeyError } from "../../src/errors.js";
import { createTransport } from "../../src/transport.js";

const config = { address: "https://homey.example.invalid:443", token: "test-secret" };
const path = "/api/manager/devices/device";
const passthrough = (value: unknown) => value;

test("validates configuration and never sends credentials across origins", async () => {
  const fetch = () => {
    throw new Error("Unexpected request");
  };
  for (const address of [
    "https://user:pass@example.invalid",
    "https://example.invalid/#",
    "https://example.invalid/path/..",
    "file:///hello",
  ]) {
    expect(() => createTransport({ ...config, address, fetch })).toThrow("address must be");
  }
  for (const timeoutMs of [0, Infinity, 1.5, 2_147_483_648])
    expect(() => createTransport({ ...config, timeoutMs, fetch })).toThrow(RangeError);
  expect(() => createTransport({ ...config, token: "invalid token", fetch })).toThrow(
    "token must be",
  );
  const transport = createTransport({ ...config, fetch });
  await expect(
    transport.get("devices.list", "//other.example.invalid", passthrough),
  ).rejects.toThrow("configured origin");
});

test("sends one authenticated GET and decodes JSON", async () => {
  let calls = 0;
  const transport = createTransport({
    ...config,
    async fetch(url, init) {
      calls++;
      expect(String(url)).toBe(`https://homey.example.invalid${path}`);
      expect(init.method).toBe("GET");
      expect(init.redirect).toBe("manual");
      expect(init.body).toBeUndefined();
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer test-secret");
      expect(new Headers(init.headers).get("content-type")).toBeNull();
      return new Response('{"key":true}');
    },
  });
  expect(calls).toBe(0);
  expect(await transport.get("devices.list", path, passthrough)).toEqual({ key: true });
  expect(calls).toBe(1);
});

test("handles redirects and HTTP failures without exposing the body or retrying", async () => {
  for (const status of [302, 401, 403, 404, 429, 500]) {
    let calls = 0;
    const transport = createTransport({
      ...config,
      async fetch() {
        calls++;
        return new Response("private message", {
          status,
          headers: { location: "https://other.example.invalid" },
        });
      },
    });
    await expect(transport.get("devices.list", path, passthrough)).rejects.toMatchObject({
      name: "HomeyError",
      operation: "devices.list",
      details: { kind: "http", status },
      message: `Homey returned HTTP ${status}.`,
    });
    expect(calls).toBe(1);
  }
});

test("distinguishes empty, malformed, oversized and invalid-shape responses", async () => {
  for (const [response, message] of [
    [new Response(null, { status: 204 }), "Homey returned an empty response."],
    [new Response(""), "Homey returned an empty response."],
    [new Response("{"), "Homey response was not valid UTF-8 JSON."],
    [new Response(new Uint8Array(8 * 1024 * 1024 + 1)), "Homey response exceeded the size limit."],
    [new Response("null"), "Homey JSON did not match the expected response shape."],
  ] as const) {
    const transport = createTransport({ ...config, fetch: async () => response });
    await expect(
      transport.get("devices.list", path, () => {
        throw new Error("private message");
      }),
    ).rejects.toMatchObject({
      details: { kind: "invalid-response", status: response.status },
      message,
    });
  }
});

test("sanitizes network errors even when thrown by injected fetch as HomeyError", async () => {
  const transport = createTransport({
    ...config,
    async fetch() {
      throw new HomeyError("devices.get", { kind: "network" }, config.token);
    },
  });
  await expect(transport.get("devices.list", path, passthrough)).rejects.toMatchObject({
    operation: "devices.list",
    details: { kind: "network" },
    message: "Homey network request failed.",
  });
});

test("distinguishes caller cancellation and timeouts before headers and during body reads", async () => {
  const beforeHeaders = createTransport({
    ...config,
    timeoutMs: 10,
    fetch: async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("fetch aborted")), { once: true });
      }),
  });
  await expect(beforeHeaders.get("devices.list", path, passthrough)).rejects.toMatchObject({
    details: { kind: "timeout" },
  });

  const caller = new AbortController();
  caller.abort("private reason");
  const preAborted = createTransport({
    ...config,
    fetch: () => {
      throw new Error("Unexpected request");
    },
  });
  await expect(
    preAborted.get("devices.list", path, passthrough, { signal: caller.signal }),
  ).rejects.toMatchObject({
    details: { kind: "abort" },
    message: "Homey request cancelled.",
  });

  const streamingCaller = new AbortController();
  const stream = (pull?: () => void) => new Response(new ReadableStream(pull ? { pull } : {}));
  const streaming = createTransport({
    ...config,
    fetch: async () => stream(() => streamingCaller.abort()),
  });
  await expect(
    streaming.get("devices.get", path, passthrough, { signal: streamingCaller.signal }),
  ).rejects.toMatchObject({ details: { kind: "abort" } });
  const stalled = createTransport({ ...config, timeoutMs: 10, fetch: async () => stream() });
  await expect(stalled.get("devices.get", path, passthrough)).rejects.toMatchObject({
    details: { kind: "timeout" },
  });
});

test("does not dispatch a GET cancelled before fetch starts", async () => {
  const caller = new AbortController();
  let calls = 0;
  const transport = createTransport({
    ...config,
    async fetch() {
      calls++;
      return Response.json({});
    },
  });
  const request = transport.get("devices.list", path, passthrough, { signal: caller.signal });
  caller.abort();
  await expect(request).rejects.toMatchObject({ details: { kind: "abort" } });
  expect(calls).toBe(0);
});

test("times out a write without attempting it again", async () => {
  let calls = 0;
  const transport = createTransport({
    ...config,
    timeoutMs: 10,
    async fetch(_url, { signal }) {
      calls++;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("fetch aborted")), { once: true });
      });
    },
  });
  await expect(transport.putCapability(`${path}/demo/capability/dim`, 0.75)).rejects.toMatchObject({
    operation: "devices.setCapability",
    details: { kind: "timeout" },
  });
  expect(calls).toBe(1);
});

test("cancels an unread response when headers arrive after caller cancellation", async () => {
  const caller = new AbortController();
  let cancels = 0;
  const transport = createTransport({
    ...config,
    async fetch() {
      caller.abort();
      return new Response(
        new ReadableStream({
          cancel: () => {
            cancels++;
          },
        }),
      );
    },
  });
  await expect(
    transport.get("devices.list", path, passthrough, { signal: caller.signal }),
  ).rejects.toMatchObject({ details: { kind: "abort" } });
  expect(cancels).toBe(1);
});
