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

type Definition = { id: string; kind: string | string[] };

async function readDefinitions(directory: string): Promise<Definition[]> {
  const files = (await readdir(directory)).filter((file) => file.endsWith(".json")).sort();
  if (files.length === 0) throw new Error("No capability JSON definitions found.");
  const definitions: Definition[] = [];
  for (const file of files) {
    const id = file.slice(0, -5);
    if (!/^[a-z][a-z0-9_]*$/.test(id)) throw new Error(`Invalid capability ID in ${file}`);
    const data: unknown = await Bun.file(join(directory, file)).json();
    const kind = readKind(data, file);
    definitions.push({ id, kind });
  }
  return definitions;
}

/** Generate local TypeScript from a directory of capability definitions. No network access. */
export async function generateCapabilityCatalog(directory: string): Promise<string> {
  const definitions = await readDefinitions(directory);
  const lines = definitions.map(
    ({ id, kind }) => `  ${JSON.stringify(id)}: ${JSON.stringify(kind)},`,
  );
  return `// Generated from local Homey definitions. Do not redistribute without checking upstream terms.\nexport default {\n${lines.join("\n")}\n} as const;\n`;
}

// First match wins. These are browsing aids, not Homey device classes.
const groups = [
  ["Lighting and switches", /^(?:onoff$|dim$|light_)/],
  [
    "Security, presence, and access",
    /^(?:homealarm_|lock(?:ed$|_)|garagedoor_|alarm_(?:contact|motion|occupancy|open|presence|tamper)$)/,
  ],
  ["Safety and other alarms", /^(?:alarm_(?!(?:battery|bin_|cleaning_pad_|stuck$|tank_)))/],
  [
    "Climate and ventilation",
    /^(?:fan_|heater_|hot_water_|oscillating$|swing_|thermostat_|target_(?:humidity|temperature)|measure_(?:humidity|temperature)$)/,
  ],
  [
    "Air quality and filters",
    /^(?:(?:measure|level)_(?:aqi|carbon_filter|ch2o|co2?|hepa_filter|nox|o3|odor|pm\d+|radon|so2|tvoc(?:_index)?)$)/,
  ],
  [
    "Energy, batteries, and EV charging",
    /^(?:alarm_battery$|battery_|ev_?charg|power_|target_power|measure_(?:battery|current|frequency|power|voltage)$|meter_(?:gas|power)$)/,
  ],
  [
    "Weather and outdoor sensors",
    /^(?:measure_(?:gust_|luminance$|moisture$|pressure$|rain|ultraviolet$|wind_)|meter_rain$)/,
  ],
  [
    "Water, valves, and pumps",
    /^(?:pump_|valve_|meter_water$|measure_(?:content_volume|ph|water)$)/,
  ],
  ["Media and audio", /^(?:audio_|channel_|media_|speaker_|volume_)/],
  ["Window coverings", /^windowcoverings_/],
  ["Kitchen and laundry", /^(?:cooking_|dishwasher_|laundry_|microwave_|oven_|refrigerator_)/],
  [
    "Robots and maintenance",
    /^(?:docked$|mower_|vacuumcleaner_|alarm_(?:bin_|cleaning_pad_|stuck$|tank_))/,
  ],
  ["General measurements and controls", /./],
] as const;

/** Generate a grouped, local Markdown index from the same definitions as the TypeScript catalog. */
export async function generateCapabilityReference(directory: string): Promise<string> {
  const definitions = await readDefinitions(directory);
  const buckets = new Map<string, Definition[]>();
  for (const [name] of groups) buckets.set(name, []);
  for (const definition of definitions) {
    const group = groups.find(([, pattern]) => pattern.test(definition.id));
    if (group) buckets.get(group[0])?.push(definition);
  }

  const lines = [
    "# Homey capability catalog",
    "",
    `**${definitions.length} built-in IDs** from local Homey definitions.`,
    "",
    "Groups are for browsing, not device classes. A listed ID does not guarantee that a paired device reports a value or that the SDK supports writing it.",
    "",
    "Generated locally. Do not redistribute without checking upstream terms.",
  ];
  for (const [name, entries] of buckets) {
    if (entries.length === 0) continue;
    lines.push(
      "",
      `## ${name} (${entries.length})`,
      "",
      "| Capability ID | Value type |",
      "| --- | --- |",
    );
    for (const { id, kind } of entries) {
      lines.push(`| \`${id}\` | ${Array.isArray(kind) ? "enum" : kind} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.main) {
  const [, , directory, output, ...rest] = Bun.argv;
  if (!directory || !output || rest.length || !/\.(?:ts|md)$/.test(output)) {
    console.error(
      "Usage: bun generate-capabilities.ts <definition-directory> <output.ts|output.md>",
    );
    process.exitCode = 1;
  } else {
    const generate = output.endsWith(".md")
      ? generateCapabilityReference
      : generateCapabilityCatalog;
    const contents = await generate(directory);
    // Avoid replacing an app file or a previously generated catalog by accident.
    await writeFile(output, contents, { flag: "wx" });
  }
}
