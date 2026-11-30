import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import manifest from "../package.json" with { type: "json" };

function run(cmd: string[], cwd = process.cwd()) {
  const { stdout, stderr, exitCode } = Bun.spawnSync({ cmd, cwd });
  if (exitCode !== 0)
    throw new Error(`${cmd[0]} failed:\n${stdout.toString()}${stderr.toString()}`);
  return stdout.toString().trim();
}

const temp = mkdtempSync(join(tmpdir(), "homey-ts-pack-"));
try {
  run(["bun", "pm", "pack", "--destination", temp]);
  const archive = join(temp, `${manifest.name}-${manifest.version}.tgz`);
  const contents = run(["tar", "-tzf", archive]).split("\n").sort();
  const expected = [
    "package/CHANGELOG.md",
    "package/LICENSE",
    "package/README.md",
    "package/dist/capabilities.d.ts",
    "package/dist/capabilities.js",
    "package/dist/client.d.ts",
    "package/dist/client.js",
    "package/dist/index.d.ts",
    "package/dist/index.js",
    "package/dist/errors.d.ts",
    "package/dist/errors.js",
    "package/dist/transport.d.ts",
    "package/dist/transport.js",
    "package/dist/internal/decode-device.d.ts",
    "package/dist/internal/decode-device.js",
    "package/dist/internal/decode-zone.d.ts",
    "package/dist/internal/decode-zone.js",
    "package/dist/internal/decode-capabilities.d.ts",
    "package/dist/internal/decode-capabilities.js",
    "package/dist/internal/capability-id.d.ts",
    "package/dist/internal/capability-id.js",
    "package/dist/internal/device-id.d.ts",
    "package/dist/internal/device-id.js",
    "package/dist/managers/devices.d.ts",
    "package/dist/managers/devices.js",
    "package/dist/managers/zones.d.ts",
    "package/dist/managers/zones.js",
    "package/dist/types/device.d.ts",
    "package/dist/types/device.js",
    "package/dist/types/zone.d.ts",
    "package/dist/types/zone.js",
    "package/docs/capabilities.md",
    "package/dist/types/capability.d.ts",
    "package/dist/types/capability.js",
    "package/package.json",
    "package/scripts/generate-capabilities.ts",
    "package/site/logo.svg",
  ].sort();
  if (JSON.stringify(contents) !== JSON.stringify(expected)) {
    throw new Error(
      `Unexpected package contents (update the allowlist for intentional distribution changes):\n${contents.join("\n")}`,
    );
  }
  const modules = join(temp, "node_modules");
  writeFileSync(join(temp, "package.json"), JSON.stringify({ type: "module" }));
  mkdirSync(modules);
  run(["tar", "-xzf", archive, "-C", temp]);
  const packed = join(modules, "homey-ts");
  renameSync(join(temp, "package"), packed);
  const readme = readFileSync(join(packed, "README.md"), "utf8");
  function readmeExample(heading: string) {
    const section = readme.split(`## ${heading}\n`)[1]?.split("\n## ")[0] ?? "";
    const snippets = Array.from(section.matchAll(/```ts\n([\s\S]*?)\n```/g), (match) => match[1]);
    if (snippets.length === 0) throw new Error(`${heading} snippets missing from packaged README.`);
    return snippets.join("\n\n");
  }
  writeFileSync(
    join(temp, "readme.mts"),
    `declare const process: { env: Record<string, string | undefined> };\n${readmeExample("Quick start")}\n\n${readmeExample("Examples")}\n`,
  );
  const definitions = join(temp, "definitions");
  mkdirSync(definitions);
  writeFileSync(join(definitions, "measure_moisture.json"), JSON.stringify({ type: "number" }));
  run(
    [
      "bun",
      "--no-env-file",
      join(packed, "scripts/generate-capabilities.ts"),
      definitions,
      "homey-capabilities.local.ts",
    ],
    temp,
  );
  writeFileSync(
    join(temp, "readme-catalog.mts"),
    `declare const address: string;\ndeclare const token: string;\n${readmeExample("Full built-in capability typing")}\nconst checked: number | null | undefined = moisture;\n`,
  );
  writeFileSync(
    join(temp, "verify.mjs"),
    `import * as sdk from 'homey-ts';
import catalog from './homey-capabilities.local.ts';
const { Homey, HomeyError } = sdk;
if (Object.keys(sdk).sort().join(',') !== 'Homey,HomeyError') throw new Error('Unexpected runtime exports');
let calls = 0;
const homey = new Homey({ address: 'https://example.invalid', token: 'fake', fetch: async (url) => {
  calls++;
  if (url.pathname === '/api/manager/zones/zone') return Response.json({ zone: { id: 'zone', parent: null } });
  return Response.json({ demo: { id: 'demo', capabilities: ['onoff'], capabilitiesObj: { onoff: { value: false } } } });
} });
if (calls !== 0) throw new Error('Unexpected request in constructor');
const [device] = await homey.devices.list();
if (device?.id !== 'demo' || calls !== 1) throw new Error('Unexpected device result');
if (!device.has('onoff') || device.has('dim') || device.peek('onoff') !== false || calls !== 1) throw new Error('Unexpected capabilities');
if ((await homey.zones.list())[0]?.parent !== null || calls !== 2) throw new Error('Unexpected zone result');
if (!(new HomeyError('devices.list', { kind: 'network' }, 'test') instanceof Error)) throw new Error('Missing HomeyError');
const catalogHomey = new Homey({ address: 'https://example.invalid', token: 'fake', fetch: async () =>
  Response.json({ id: 'demo', capabilitiesObj: { 'measure_moisture.soil': { value: 42 } } })
}, catalog);
const catalogDevice = await catalogHomey.devices.get('demo');
if (catalogDevice.peek('measure_moisture.soil') !== 42) throw new Error('Generated catalog read failed');
try { await import('homey-ts/dist/internal/decode-device.js'); throw new Error('Unexpected deep import'); }
catch (error) {
  if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED' && !(process.versions.bun && error.code === 'ERR_MODULE_NOT_FOUND')) throw error;
}
`,
  );
  writeFileSync(
    join(temp, "verify.mts"),
    `import { Homey, type HomeyDevice, type HomeyZone } from 'homey-ts';
const homey = new Homey({ address: 'http://example.invalid', token: 'fake' });
const devices: readonly HomeyDevice[] = await homey.devices.list();
const zones: readonly HomeyZone[] = await homey.zones.list();
// @ts-expect-error Zones are read-only.
zones.push({ id: 'bad' });
// @ts-expect-error Devices are read-only.
devices.push({ id: 'bad' });
const light = await homey.devices.get('demo');
const brightness: number | null = await light.get('dim');
await light.set('dim', 0.75);
// @ts-expect-error Dim requires a number.
await light.set('dim', true);
`,
  );
  run(["bun", "--no-env-file", "verify.mjs"], temp);
  run(
    [
      join(process.cwd(), "node_modules/.bin/tsc"),
      "--noEmit",
      "--strict",
      "--module",
      "NodeNext",
      "verify.mts",
      "readme.mts",
      "readme-catalog.mts",
    ],
    temp,
  );
  console.log(
    "Packed ESM, export encapsulation, declarations, README examples and catalog workflow verified in Bun.",
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
