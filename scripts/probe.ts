import { parseArgs } from "node:util";
import { saveCapture } from "./discovery/capture.js";
import { requestProbe } from "./discovery/http.js";
import { isOperation, operations } from "./discovery/operations.js";

const help = `Usage: bun run probe [--list | --help | --operation NAME [--live] [--timeout-ms N] [--raw]]

Environment: HOMEY_ADDRESS (trusted local origin), HOMEY_API_KEY, HOMEY_DEVICE_ID (devices.get).
No arguments or --list: list available operations. Without --live: print plan only.
--timeout-ms: 1–120000, defaults to 10000 (headers and body).
--raw: additionally keep parsed private JSON in .probe/ (requires --live).
Live mode sends exactly one GET with no retries, redirects or discovery.`;

export function parseProbeArgs(args: string[]) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      options: {
        list: { type: "boolean" },
        help: { type: "boolean" },
        live: { type: "boolean" },
        raw: { type: "boolean" },
        operation: { type: "string" },
        "timeout-ms": { type: "string" },
      },
    }));
  } catch {
    throw new Error("Invalid arguments. Use --help for usage.");
  }
  if (values.help) return { kind: "help" } as const;
  if (args.length === 0 || (values.list && args.length === 1)) return { kind: "list" } as const;
  if (values.list || !values.operation || !isOperation(values.operation)) {
    throw new Error("Select one allowlisted --operation (see --list).");
  }
  if (values.raw && !values.live) throw new Error("--raw requires --live.");
  const timeout = values["timeout-ms"] ?? "10000";
  const timeoutMs = Number(timeout);
  if (!/^\d+$/.test(timeout) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new Error("--timeout-ms must be an integer between 1 and 120000.");
  }
  return {
    kind: "probe",
    operation: values.operation,
    timeoutMs,
    live: values.live ?? false,
    raw: values.raw ?? false,
  } as const;
}

async function main() {
  const plan = parseProbeArgs(Bun.argv.slice(2));
  if (plan.kind === "help") return console.log(help);
  if (plan.kind === "list") {
    for (const [name, { manager, path }] of Object.entries(operations)) {
      console.log(`${name}  GET /api/manager/${manager}${path}`);
    }
    return;
  }
  const { operation, timeoutMs, live, raw } = plan;
  if (!live)
    return console.log(
      `Dry run: ${operation} (GET, timeout ${timeoutMs} ms). No request sent; add --live to opt in.`,
    );
  const result = await requestProbe(operation, Bun.env, timeoutMs);
  let directory: string;
  try {
    directory = await saveCapture(result, raw);
  } catch {
    throw new Error(
      "Could not complete the private capture in .probe. Check disk space, permissions and fixture size; partial output may remain.",
    );
  }
  console.log(
    `${operation}: HTTP ${result.status}, ${result.body.kind}. Private capture: ${directory}`,
  );
  if (result.status < 200 || result.status >= 300 || result.body.kind !== "json")
    process.exitCode = 1;
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Probe failed.");
    process.exitCode = 1;
  }
}
