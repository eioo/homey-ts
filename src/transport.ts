import { HomeyError } from "./errors.js";
import type { HomeyOperation } from "./errors.js";

/** A fetch implementation must honor AbortSignal and redirect: "manual". */
export type HomeyFetch = (url: URL, init: RequestInit) => Promise<Response>;

/** Configuration for a local Homey connection. */
export interface HomeyOptions {
  /** HTTP(S) origin with no path, query, fragment, or embedded credentials. */
  readonly address: string;
  /** Local API key. Keep it server-side. */
  readonly token: string;
  /** Timeout for each request, including the response body. Defaults to 10,000 ms. */
  readonly timeoutMs?: number;
  /** Override the standard fetch implementation, for example in offline tests. */
  readonly fetch?: HomeyFetch;
}

/** Per-request options shared by managers. */
export interface RequestOptions {
  /** Cancels the request and response body read. */
  readonly signal?: AbortSignal;
}

const maxBodyBytes = 8 * 1024 * 1024;

function parseOrigin(address: string): URL {
  if (typeof address === "string" && /^https?:\/\/[^/?#@\\\s]+\/?$/i.test(address)) {
    try {
      return new URL(address);
    } catch {
      // Keep configuration details out of the error.
    }
  }
  throw new TypeError("Homey address must be an HTTP(S) origin without credentials or a path.");
}

export function createTransport({
  address,
  token,
  timeoutMs = 10_000,
  fetch: fetcher = globalThis.fetch,
}: HomeyOptions) {
  const origin = parseOrigin(address);
  if (typeof token !== "string" || !/^[\x21-\x7e]+$/.test(token)) {
    throw new TypeError(
      "Homey token must be non-empty and contain no spaces or control characters.",
    );
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new RangeError("Homey timeoutMs must be an integer between 1 and 2147483647.");
  }

  async function request<T>(
    method: "GET" | "PUT",
    operation: HomeyOperation,
    path: string,
    decode: (data: unknown) => T,
    options?: RequestOptions,
    body?: string,
  ): Promise<T> {
    const url = new URL(path, origin);
    if (url.origin !== origin.origin)
      throw new TypeError("Homey request must stay on the configured origin.");

    const caller = options?.signal;
    if (caller?.aborted)
      throw new HomeyError(operation, { kind: "abort" }, "Homey request cancelled.");
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    caller?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await Promise.resolve()
        .then(() => {
          controller.signal.throwIfAborted();
          return fetcher(url, {
            method,
            redirect: "manual",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
              ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { body }),
            signal: controller.signal,
          });
        })
        .catch(() => {
          throw new HomeyError(operation, { kind: "network" }, "Homey network request failed.");
        });
      if (controller.signal.aborted) {
        void response.body?.cancel().catch(() => {});
        controller.signal.throwIfAborted();
      }
      const status = response.status;
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new HomeyError(operation, { kind: "http", status }, `Homey returned HTTP ${status}.`);
      }
      if (method === "PUT") {
        void response.body?.cancel().catch(() => {});
        return decode(undefined);
      }
      const invalid = (message: string) =>
        new HomeyError(operation, { kind: "invalid-response", status }, message);
      const reader = response.body?.getReader();
      if (!reader) throw invalid("Homey returned an empty response.");

      let bytes = 0;
      const chunks: string[] = [];
      const text = new TextDecoder("utf-8", { fatal: true });
      const cancelBody = () => {
        void reader.cancel().catch(() => {});
      };
      controller.signal.addEventListener("abort", cancelBody, { once: true });
      try {
        for (;;) {
          const { done, value } = await reader.read().catch(() => {
            throw new HomeyError(operation, { kind: "network" }, "Homey response stream failed.");
          });
          controller.signal.throwIfAborted();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxBodyBytes) throw invalid("Homey response exceeded the size limit.");
          try {
            chunks.push(text.decode(value, { stream: true }));
          } catch {
            throw invalid("Homey response was not valid UTF-8 JSON.");
          }
        }
      } finally {
        controller.signal.removeEventListener("abort", cancelBody);
        cancelBody();
        reader.releaseLock();
      }
      if (bytes === 0) throw invalid("Homey returned an empty response.");
      let data: unknown;
      try {
        chunks.push(text.decode());
        data = JSON.parse(chunks.join(""));
      } catch {
        throw invalid("Homey response was not valid UTF-8 JSON.");
      }
      try {
        return decode(data);
      } catch {
        throw invalid("Homey JSON did not match the expected response shape.");
      }
    } catch (error) {
      if (timedOut)
        throw new HomeyError(operation, { kind: "timeout" }, "Homey request timed out.");
      if (controller.signal.aborted)
        throw new HomeyError(operation, { kind: "abort" }, "Homey request cancelled.");
      if (error instanceof HomeyError) throw error;
      throw new HomeyError(operation, { kind: "network" }, "Homey network request failed.");
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", onAbort);
    }
  }
  return {
    get<T>(
      operation: HomeyOperation,
      path: string,
      decode: (data: unknown) => T,
      options?: RequestOptions,
    ) {
      return request("GET", operation, path, decode, options);
    },
    putCapability(path: string, value: boolean | number | string, options?: RequestOptions) {
      return request(
        "PUT",
        "devices.setCapability",
        path,
        () => {},
        options,
        JSON.stringify({ value }),
      );
    },
  };
}

export type Transport = ReturnType<typeof createTransport>;
