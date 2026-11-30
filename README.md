<p align="center">
  <img src="site/logo.svg" width="96" height="96" alt="House outline with code brackets" />
</p>

<h1 align="center">homey-ts</h1>

<p align="center"><strong>A typed, local-first SDK for Homey.</strong></p>

<p align="center">
  <a href="https://eioo.github.io/homey-ts/">Project site</a> ·
  <a href="https://eioo.github.io/homey-ts/api/">API reference</a> ·
  <a href="docs/capabilities.md">Capabilities</a> ·
  <a href="https://github.com/eioo/homey-ts/actions/workflows/ci.yml">CI</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

List devices and zones, read typed capability values, and control supported lights directly over your local network. Built for Bun, with native `fetch` and zero runtime dependencies. No cloud authentication or realtime subscriptions.

## Installation

Bun 1.4.3+ is the official toolchain. Version `0.1.0` is not yet published to npm. To build locally:

```sh
bun install --frozen-lockfile
bun run build
bun pm pack
```

From a Bun app, run `bun add /path/to/homey-ts-0.1.0.tgz`.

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

These examples build on the quick start and reuse the `light` fetched in the first example. Replace `your-device-id` with an ID from the table.

### Read fresh state

```ts
const light = await homey.devices.get("your-device-id");
const lastBrightness = light.peek("dim"); // number | null | undefined
const currentBrightness = await light.get("dim"); // number | null
```

`devices.list()` lists all devices. `list({ class: "light" })` filters locally after one GET. Each returned device is a snapshot with the same methods as a device from `devices.get(id)`.

| To…                                             | Use                      | Requests                |
| ----------------------------------------------- | ------------------------ | ----------------------- |
| Read a value already fetched                    | `light.peek("dim")`      | None                    |
| Read a fresh value                              | `await light.get("dim")` | One device GET per call |
| Check whether the snapshot reports a capability | `light.has("dim")`       | None                    |
| List reported capability IDs                    | `light.capabilities`     | None                    |

Use `peek()` when displaying multiple values or looping over devices. It returns `null` for an explicit null and `undefined` for missing or unrecognized values. `get()` returns `null` for all three and does not update the snapshot. To refresh several values together, fetch the device once and call `peek()` on the new snapshot.

Typed reads accept dotted IDs such as `measure_temperature.inside` and look up the exact ID. `capabilities` uses Homey's list when present, even if empty, and falls back to state keys otherwise.

### Read a custom or dynamic capability

```ts
for (const id of light.capabilities) {
  const value = light.peekCustom(id); // unknown; no extra request
  if (typeof value === "number") console.log(id, value);
}
```

`device.getCustom(id)` fetches an arbitrary ID with one GET; missing and explicit null both return `null`. `device.peekCustom(id)` reads the snapshot, preserving missing `undefined` and explicit `null`. Both preserve raw values without coercion. Use these methods for app-defined IDs, dynamic strings, or values outside the typed catalog.

### Control a light

This changes the physical light. Choose the device deliberately and use a key that permits control.

```ts
if (light.has("dim")) {
  await light.set("dim", 0.75);
}
```

`light.set(id, value)` supports `onoff`, `dim`, `light_hue`, `light_saturation`, `light_temperature`, and `light_mode`. Numeric values must be between 0 and 1. The SDK rejects writes when the snapshot's explicit list omits the capability or its state marks it non-writable. Otherwise Homey decides whether to accept the write; `has()` does not grant permission. The SDK sends one PUT, does not retry, and does not update the snapshot. Success means Homey acknowledged the request, not that the physical light reached the requested state. Writes are tested with mocked fetch only.

If a write times out or is cancelled after dispatch, Homey may still apply it. Check the current state before deciding whether to try again.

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

Construction does not make a request. Network methods take optional `{ signal }` for cancellation and use the configured `timeoutMs` (10 seconds by default). On request failure, narrow `error instanceof HomeyError`, then check `error.details.kind` and, for HTTP or invalid-response errors, `error.details.status`. Error messages do not include credentials or response bodies.

## Full built-in capability typing

See the [capability guide](docs/capabilities.md) for grouped default coverage and instructions to generate the full Markdown index.

The SDK ships a [reviewed default set](https://eioo.github.io/homey-ts/api/interfaces/ReadableCapabilityMap.html). For the full [Homey catalog](https://apps-sdk-v3.developer.homey.app/tutorial-device-capabilities.html), generate a local TypeScript file from `homey-lib`'s capability JSON definitions. The generator was verified with all 184 IDs in `homey-lib` `2.54.0`. It only reads local files, and `homey-lib` is not a runtime dependency. Upstream definitions and generated output are not bundled; check upstream terms before redistributing them.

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

`get()` and `peek()` validate numbers, booleans, strings, and enum literals. The SDK's default readers take precedence if the catalog overlaps. Catalog presence does not imply that a device reports a value, that firmware supports the ID, or that the capability is writable. The `set()` allowlist stays limited to light controls.

## API keys

Create a local API key in the [Homey Web App](https://my.homey.app/) using the smallest required permissions. Local API keys do not require an OAuth callback URL. See [Homey's API key guide](https://support.homey.app/hc/en-us/articles/8178797067292-Create-and-use-API-Keys-on-Homey-Pro). The initial target is a Homey Pro with local API-key support; compatibility beyond tested hardware is not claimed.

The local API spec declares `homey.device.readonly` for device reads, `homey.zone.readonly` for zone listing, and `homey.device.control` for capability writes. Minimum key permissions remain unverified on hardware.

Keep keys on a trusted backend, never in a public browser bundle. For a single-light dashboard, expose only the allowed device and operations through your own backend. Plain HTTP on a LAN is not encrypted; use a trusted network or verified HTTPS when available.

## Roadmap

### Available today

- [x] Local API-key authentication, device listing and filtering, and zone listing.
- [x] Typed capability reads from a snapshot or a fresh request.
- [x] Generate full built-in capability typing locally without bundling upstream definitions.
- [x] Typed writes for selected light capabilities. Tested with mocked responses; not yet verified on hardware.
- [x] Hosted [API reference](https://eioo.github.io/homey-ts/api/) and offline CI checks.

### Next

- [ ] Publish the first npm release.
- [ ] Verify light writes on real hardware and document compatibility across more Homey models and firmware versions.
- [ ] Confirm the minimum API-key permissions needed for reads and writes.

Realtime subscriptions, cloud authentication, and broader API coverage are not implemented or scheduled for the first release.

## Development

Use Bun 1.4.3 for development:

```sh
bun install --frozen-lockfile
bun run check
bun run build
bun run verify:package
bun run docs
```

Run `bun run site:build` and open `out/site/index.html` to preview the landing page and API reference. CI attaches the built site as `docs-site`. To publish it, set **Settings → Pages → Source → GitHub Actions** in the repository, then run the **GitHub Pages** workflow on the default branch. Pushes to default branches named `main` or `master` redeploy automatically.

Run `bun run docs` for the standalone TypeDoc reference at `out/api-docs/index.html`. TypeDoc builds from `src/index.ts` and its TSDoc comments; TypeScript is pinned to 6.0.3 for TypeDoc compatibility.

Oxlint and Oxfmt enforce lint and formatting; `tsc` checks types and emits ESM and declarations. `dev` watches type checks; `test:watch` watches offline tests. `check` runs format verification, lint, typecheck and `bun test`. CI tests the packed ESM in Bun 1.4.3 and type-checks the README examples against the packed declarations.

The [device manager](src/managers/devices.ts) binds validated snapshots to the client. [Capability validators](src/capabilities.ts) own the supported value rules, and the [transport](src/transport.ts) handles requests, timeouts, and errors. See the [API evidence ledger](docs/api-evidence.md) for which behavior is documented, observed on hardware, or only tested with mocks.

## Upstream references

- [Homey Web API](https://api.developer.homey.app/)
- [HTTP specification](https://api.developer.homey.app/http-and-socket.io/http-specification)
- [Official SDK](https://github.com/athombv/node-homey-api)
- [Homey shared definitions](https://github.com/athombv/node-homey-lib)

## License

The original SDK code is licensed under the [MIT License](LICENSE). This independent project is not affiliated with or endorsed by Athom, and does not redistribute Athom's SDK or capability catalog.
