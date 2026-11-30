<p align="center">
  <img src="site/logo.svg" width="96" height="96" alt="House outline with code brackets" />
</p>

<h1 align="center">homey-ts</h1>

<p align="center"><strong>An unofficial TypeScript SDK for the local Homey Web API.</strong></p>

<p align="center">
  <a href="https://eioo.github.io/homey-ts/">Project site</a> ·
  <a href="https://eioo.github.io/homey-ts/api/">API reference</a> ·
  <a href="docs/capabilities.md">Capabilities</a> ·
  <a href="https://github.com/eioo/homey-ts/actions/workflows/ci.yml">CI</a> ·
  <a href="#features">Features</a>
</p>

## Features

- List devices and zones. Filter devices by class after one GET.
- Read typed capabilities from a snapshot or fetch fresh values. [See supported IDs and custom reads](docs/capabilities.md).
- Control supported lights. Writes have been tested with mocks, not hardware.

Bun only, ESM, native `fetch`, and no runtime dependencies. The SDK uses local API keys and does not support cloud authentication or realtime subscriptions.

## Installation

Version `0.1.0` isn't on npm yet. Use Bun 1.4.3 or later to build and pack from the repository root:

```sh
bun install --frozen-lockfile
bun run build
bun pm pack
```

In your app, run `bun add /path/to/homey-ts-0.1.0.tgz`.

## Quick start

Set `HOMEY_ADDRESS` to your trusted local Homey origin and `HOMEY_API_KEY` to a local key. See [API keys](#api-keys) for setup and permissions.

```ts
import { Homey } from "homey-ts";

const { HOMEY_ADDRESS: address, HOMEY_API_KEY: token } = process.env;
if (!address || !token) throw new Error("Set HOMEY_ADDRESS and HOMEY_API_KEY.");
const homey = new Homey({ address, token });

const lights = await homey.devices.list({ class: "light" });
console.table(
  lights.map((light) => ({
    id: light.id,
    name: light.name,
    on: light.peek("onoff"),
    brightness: light.peek("dim"),
  })),
);
```

## Examples

Use a device ID from the quick-start table. The examples below share `homey` and `light`.

### Read fresh state

```ts
const light = await homey.devices.get("your-device-id");
const lastBrightness = light.peek("dim"); // number | null | undefined
const currentBrightness = await light.get("dim"); // number | null
```

| To…                                             | Use                      | Requests                |
| ----------------------------------------------- | ------------------------ | ----------------------- |
| Read a value already fetched                    | `light.peek("dim")`      | None                    |
| Read a fresh value                              | `await light.get("dim")` | One device GET per call |
| Check whether the snapshot reports a capability | `light.has("dim")`       | None                    |
| List reported capability IDs                    | `light.capabilities`     | None                    |

`peek()` returns `null` for an explicit null and `undefined` for missing or invalid values. `get()` returns `null` in all three cases and leaves the snapshot unchanged. To refresh several values, fetch the device once and call `peek()` on the new snapshot. Use exact IDs, including any suffix (for example, `measure_temperature.inside`).

`capabilities` uses Homey's list when present, even if empty, and falls back to state keys otherwise.

### Read a custom or dynamic capability

```ts
for (const id of light.capabilities) {
  const value = light.peekCustom(id); // unknown; no extra request
  if (typeof value === "number") console.log(id, value);
}
```

Both custom methods return raw values as `unknown`. `peekCustom()` preserves missing `undefined` and explicit `null`; `getCustom()` sends one GET and returns `null` in either case.

### Control a light

This changes the physical light. Use the intended device ID and a key with control permission.

```ts
if (light.has("dim")) {
  await light.set("dim", 0.75);
}
```

`set()` supports `onoff`, `dim`, `light_hue`, `light_saturation`, `light_temperature`, and `light_mode`. Numeric values must be between 0 and 1. The SDK rejects the write if Homey's capability list omits the ID or its state marks it non-writable. `has()` checks presence only.

The SDK sends one PUT without retrying or updating the snapshot. Success means Homey accepted the request, not that the light changed. After a timeout or cancellation, check the current state before retrying: Homey may already have applied the write.

### Find a device's room

```ts
const zones = await homey.zones.list();
const room = zones.find((zone) => zone.id === light.zone);
console.log(room?.name ?? "Unknown room");
```

`device.zone` may be missing or unmatched. `device.available` is a snapshot flag, not a live reachability check.

### Handle request errors

```ts
import { HomeyError } from "homey-ts";

try {
  await homey.devices.list({ signal: AbortSignal.timeout(2_000) });
} catch (error) {
  if (!(error instanceof HomeyError)) throw error;
  console.error(error.operation, error.details.kind, error.message);
}
```

`new Homey()` makes no request. Requests accept an optional `{ signal }` and default to a 10-second timeout (`timeoutMs`). For HTTP or invalid-response errors, see `error.details.status`. Error messages omit credentials and response bodies.

## Full built-in capability typing

The SDK types 24 IDs by default. To type all 184 IDs from `homey-lib` 2.54.0, generate a catalog in your app. `homey-lib` is only needed for generation. The SDK ships neither the upstream definitions nor the generated catalog; check upstream terms before redistributing them. See the [capability guide](docs/capabilities.md) for grouped coverage and a Markdown index.

```sh
bun add --dev --exact --ignore-scripts homey-lib@2.54.0
bun ./node_modules/homey-ts/scripts/generate-capabilities.ts \
  ./node_modules/homey-lib/assets/capability/capabilities \
  ./homey-capabilities.local.ts
```

```ts
import { Homey } from "homey-ts";
import catalog from "./homey-capabilities.local.js";

const homey = new Homey({ address, token }, catalog); // credentials from Quick start
const device = await homey.devices.get("your-device-id");
const moisture = device.peek("measure_moisture"); // number | null | undefined
```

Catalog keys must start with a lowercase letter and contain only lowercase letters, digits, and underscores. Use dotted IDs on device reads, not as catalog keys. The default types take precedence on overlap. The catalog adds read types; it does not guarantee device support or add writes.

## API keys

Create a local API key for Homey Pro in the [Homey Web App](https://my.homey.app/). Follow [Homey's API key guide](https://support.homey.app/hc/en-us/articles/8178797067292-Create-and-use-API-Keys-on-Homey-Pro) and grant only the permissions you need. No OAuth callback is required.

The local API spec declares `homey.device.readonly` for device reads, `homey.zone.readonly` for zone listing, and `homey.device.control` for capability writes. Minimum key permissions remain unverified on hardware.

Keep keys on a trusted backend, never in a browser bundle. Plain HTTP is unencrypted even on a LAN; use a trusted network or verified HTTPS.

## Development

Use Bun 1.4.3 for development:

```sh
bun install --frozen-lockfile
bun run check
bun run build
bun run verify:package
bun run docs
```

`check` runs formatting, lint, type checks, and offline tests. `verify:package` tests the packed SDK and type-checks the quick start and examples against its declarations. To preview GitHub Pages, run `bun run site:build` and open `out/site/index.html`.

See the [API evidence ledger](https://github.com/eioo/homey-ts/blob/master/docs/api-evidence.md) for upstream references and what has been verified on hardware.

## License

The original SDK code is licensed under the [MIT License](LICENSE). This independent project is not affiliated with or endorsed by Athom, and does not redistribute Athom's SDK or capability catalog.
