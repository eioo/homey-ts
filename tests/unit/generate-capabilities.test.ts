import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateCapabilityCatalog } from "../../scripts/generate-capabilities.js";

test("generates only IDs and value types from local definitions in stable order", async () => {
  const directory = await mkdtemp(join(tmpdir(), "homey-catalog-"));
  try {
    for (const [id, definition] of Object.entries({
      demo_string: { type: "string" },
      demo_number: { type: "number" },
      demo_mode: { type: "enum", values: [{ id: "z" }, { id: "a" }] },
      demo_flag: { type: "boolean", getable: false, title: { en: "Unneeded title" } },
    })) {
      await Bun.write(join(directory, `${id}.json`), JSON.stringify(definition));
    }
    const source = await generateCapabilityCatalog(directory);
    expect(source.split("\n").slice(2, -2)).toEqual([
      '  "demo_flag": "boolean",',
      '  "demo_mode": ["a","z"],',
      '  "demo_number": "number",',
      '  "demo_string": "string",',
    ]);
    await Bun.write(join(directory, "future.json"), '{"type":"object"}');
    await expect(generateCapabilityCatalog(directory)).rejects.toThrow("future.json");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
