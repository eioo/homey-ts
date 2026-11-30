import { createHash } from "node:crypto";
import { isRecord, json } from "./discovery/json.js";
import { operations } from "./discovery/operations.js";

export function generateInventory(input: unknown, sourceSha256: string) {
  if (!isRecord(input) || !isRecord(input.managers))
    throw new Error("Expected a Homey managers object.");
  const managers = Object.values(input.managers).filter(isRecord);
  const endpoints = Object.entries(operations).map(([key, expected]) => {
    const matches = managers.filter(({ id }) => id === expected.manager);
    const manager = matches[0];
    const candidate = isRecord(manager?.operations)
      ? manager.operations[expected.operationId]
      : undefined;
    if (
      matches.length !== 1 ||
      !isRecord(candidate) ||
      candidate.private !== false ||
      typeof candidate.method !== "string" ||
      candidate.method.toUpperCase() !== "GET" ||
      candidate.path !== expected.path ||
      (candidate.availability !== undefined &&
        candidate.availability !== "both" &&
        candidate.availability !== "local") ||
      !isRecord(candidate.parameters) ||
      !Array.isArray(candidate.scopes)
    ) {
      throw new Error(
        `Missing or changed route metadata for ${key}; review before updating the allowlist.`,
      );
    }
    const parameters = Object.entries(candidate.parameters);
    if (
      key === "devices.get"
        ? parameters.length !== 1 ||
          parameters[0]?.[0] !== "id" ||
          !isRecord(candidate.parameters.id) ||
          candidate.parameters.id.in !== "path" ||
          candidate.parameters.id.required !== true ||
          candidate.parameters.id.type !== "string"
        : parameters.length !== 0
    ) {
      throw new Error(`Changed request parameters for ${key}; review upstream drift.`);
    }
    const scopes = candidate.scopes.filter(
      (scope: unknown): scope is string =>
        typeof scope === "string" && /^homey\.[a-z.]+$/.test(scope),
    );
    if (scopes.length !== candidate.scopes.length) throw new Error(`Unexpected scopes for ${key}.`);
    return {
      key,
      method: "GET",
      path: `/api/manager/${expected.manager}${expected.path}`,
      operationId: expected.operationId,
      requiredPathParameters: parameters.map(([name]) => name),
      scopes: scopes.sort(),
    };
  });
  return json({ sourceSha256, endpoints });
}

const usage =
  "Usage: bun run generate -- <local-v3-spec-or-full-cli-schema.json>\nPrints a review-only GET route inventory (not response types). Keep output local.";

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  if (args.length === 0 || args[0] === "--help") console.log(usage);
  else if (args.length !== 1 || !args[0]) {
    console.error(usage);
    process.exitCode = 1;
  } else {
    try {
      const text = await Bun.file(args[0]).text();
      const input: unknown = JSON.parse(text);
      process.stdout.write(
        generateInventory(input, createHash("sha256").update(text).digest("hex")),
      );
    } catch (error) {
      console.error(
        error instanceof SyntaxError
          ? "Invalid input JSON."
          : error instanceof Error
            ? error.message
            : "Generation failed.",
      );
      process.exitCode = 1;
    }
  }
}
