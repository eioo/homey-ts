import { route } from "./operations.js";
import type { Operation } from "./operations.js";

export const maxBodyBytes = 8 * 1024 * 1024;
export type ProbeFetch = (url: URL, init: RequestInit & BunFetchRequestInit) => Promise<Response>;

type Body =
  | { kind: "json"; value: unknown }
  | { kind: "empty" | "invalid-json" | "too-large" | "timeout" | "read-failed" | "redirect" };

export interface ProbeResult {
  operation: Operation;
  status: number;
  contentType: string | null;
  bytesRead: number;
  elapsedMs: number;
  body: Body;
}

function target(address: string | undefined): URL {
  // Check the original text too: URL normalizes dot segments and empty query/hash markers.
  if (!address || !/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(address)) {
    throw new Error("HOMEY_ADDRESS must be an HTTP(S) origin without credentials or a path.");
  }
  try {
    return new URL(address);
  } catch {
    throw new Error("HOMEY_ADDRESS is not a valid HTTP(S) origin.");
  }
}

export async function requestProbe(
  operation: Operation,
  env: Readonly<Record<string, string | undefined>>,
  timeoutMs: number,
  fetcher: ProbeFetch = globalThis.fetch,
): Promise<ProbeResult> {
  const origin = target(env.HOMEY_ADDRESS);
  const token = env.HOMEY_API_KEY;
  if (!token || !/^[\x21-\x7e]+$/.test(token)) {
    throw new Error("HOMEY_API_KEY is required and must not contain spaces or control characters.");
  }
  const url = new URL(route(operation, env.HOMEY_DEVICE_ID), origin);
  const signal = AbortSignal.timeout(timeoutMs);
  const started = performance.now();
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "manual",
      signal,
      proxy: "", // Bun: bypass environment proxies; send the key directly to the selected origin.
      tls: { rejectUnauthorized: true },
    });
  } catch {
    throw new Error(
      signal.aborted
        ? "Probe timed out before headers."
        : "Probe network request failed. Check the address, network and TLS configuration.",
    );
  }

  let bytesRead = 0;
  async function readBody(): Promise<Body> {
    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => {});
      return { kind: "redirect" };
    }
    if (!response.body) return { kind: "empty" };
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const chunks: string[] = [];
    try {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          bytesRead += value.byteLength;
          if (bytesRead > maxBodyBytes) return { kind: "too-large" };
          try {
            chunks.push(decoder.decode(value, { stream: true }));
          } catch {
            return { kind: "invalid-json" };
          }
        }
      } catch {
        return { kind: signal.aborted ? "timeout" : "read-failed" };
      }
      if (bytesRead === 0) return { kind: "empty" };
      try {
        chunks.push(decoder.decode());
        const value: unknown = JSON.parse(chunks.join(""));
        return { kind: "json", value };
      } catch {
        return { kind: "invalid-json" };
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
  }

  const body = await readBody();
  return {
    operation,
    status: response.status,
    contentType: response.headers.get("content-type"),
    bytesRead,
    elapsedMs: Math.round(performance.now() - started),
    body,
  };
}
