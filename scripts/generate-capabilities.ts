import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readKind(value: unknown, file: string): string | string[] {
  if (isRecord(value)) {
    const { type, values } = value;
    if (type === "boolean" || type === "number" || type === "string") return type;
    if (type === "enum" && Array.isArray(values) && values.length > 0) {
      const ids = values.map((entry: unknown) => {
        if (isRecord(entry) && typeof entry.id === "string") return entry.id;
        throw new Error(`Invalid enum entry in ${file}`);
      });
      if (new Set(ids).size !== ids.length) throw new Error(`Duplicate enum IDs in ${file}`);
      return ids.sort();
    }
  }
  throw new Error(`Unsupported capability definition in ${file}`);
}

/** Generate local TypeScript from a directory of capability definitions. No network access. */
export async function generateCapabilityCatalog(directory: string): Promise<string> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json")).sort();
  if (files.length === 0) throw new Error("No capability JSON definitions found.");
  const lines: string[] = [];
  for (const file of files) {
    const id = file.slice(0, -5);
    if (!/^[a-z][a-z0-9_]*$/.test(id)) throw new Error(`Invalid capability ID in ${file}`);
    const data: unknown = await Bun.file(join(directory, file)).json();
    const kind = readKind(data, file);
    lines.push(`  ${JSON.stringify(id)}: ${JSON.stringify(kind)},`);
  }
  return `// Generated from local Homey definitions. Do not redistribute without checking upstream terms.\nexport default {\n${lines.join("\n")}\n} as const;\n`;
}

if (import.meta.main) {
  const [, , directory, output, ...rest] = Bun.argv;
  if (!directory || !output || rest.length || !output.endsWith(".ts")) {
    console.error("Usage: bun generate-capabilities.ts <definition-directory> <output.ts>");
    process.exitCode = 1;
  } else {
    const contents = await generateCapabilityCatalog(directory);
    // Avoid replacing an app file or a previously generated catalog by accident.
    await writeFile(output, contents, { flag: "wx" });
  }
}
