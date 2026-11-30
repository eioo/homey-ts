# homey-ts

Unofficial TypeScript SDK for the local Homey Web API. List devices and zones, read capability values, and control supported lights. ESM only, with native `fetch` and no runtime dependencies. No cloud authentication or realtime subscriptions.

## Installation

Bun 1.4.3+ is the official toolchain. Version `0.1.0` is not yet published to npm. To build locally:

```sh
bun install --frozen-lockfile
bun run build
bun pm pack
```

From a Bun app, run `bun add /path/to/homey-ts-0.1.0.tgz`.

## Quick start

```ts
import { Homey } from "homey-ts";

const { HOMEY_ADDRESS: address, HOMEY_API_KEY: token } = process.env;
if (!address || !token) throw new Error("Set HOMEY_ADDRESS and HOMEY_API_KEY.");
const homey = new Homey({ address, token });

const lights = await homey.devices.list({ class: "light" });
console.table(lights.map(({ id, name }) => ({ id, name })));

const light = await homey.devices.get("your-device-id");
const brightness = light.peek("dim"); // number | null | undefined; no extra request

// This changes the physical light. Uncomment only if intended and your key permits control.
// if (light.has("onoff")) await light.set("onoff", true);
// if (light.has("dim")) await light.set("dim", 0.75);
// if (light.has("light_hue")) await light.set("light_hue", 0.5);
```

### Read capabilities

`devices.list()` lists all devices. `list({ class: "light" })` filters locally after one GET. Each returned device is a snapshot with the same methods as a device from `devices.get(id)`.

| To…                                             | Use                      | Requests                |
| ----------------------------------------------- | ------------------------ | ----------------------- |
| Read a value already fetched                    | `light.peek("dim")`      | None                    |
| Read a fresh value                              | `await light.get("dim")` | One device GET per call |
| Check whether the snapshot reports a capability | `light.has("dim")`       | None                    |
| List reported capability IDs                    | `light.capabilities`     | None                    |

Use `peek()` when displaying multiple values or looping over devices. It returns `null` for an explicit null and `undefined` for missing or unrecognized values. `get()` returns `null` for all three and does not update the snapshot. To refresh several values together, fetch the device once and call `peek()` on the new snapshot.

Typed reads accept standard dotted IDs, such as `measure_temperature.inside`, and look up the exact ID. Use `light.capabilityStates?.get(id)?.value` for custom values, which remain `unknown`. `capabilities` uses Homey's list when present, even if empty, and falls back to state keys otherwise. See [Homey's built-in capability reference](https://apps-sdk-v3.developer.homey.app/tutorial-device-capabilities.html) for the wider catalog.

### Control a light

`light.set(id, value)` supports `onoff`, `dim`, `light_hue`, `light_saturation`, `light_temperature`, and `light_mode`. Numeric values must be between 0 and 1. The SDK rejects writes when the snapshot's explicit list omits the capability or its state marks it non-writable. Otherwise Homey decides whether to accept the write; `has()` does not grant permission. The SDK sends one PUT, does not retry, and does not update the snapshot. Success means Homey acknowledged the request, not that the physical light reached the requested state. Writes are tested with mocked fetch only.

If a write times out or is cancelled after dispatch, Homey may still apply it. Check the current state before deciding whether to try again.

### Zones and errors

Use `homey.zones.list()` to fetch rooms. Match `device.zone` to a zone's `id`; the reference may be missing or unmatched. `device.available` is a snapshot flag, not a live reachability check.

Construction does not make a request. Network methods take optional `{ signal }` for cancellation and use the configured `timeoutMs` (10 seconds by default). On request failure, narrow `error instanceof HomeyError`, then check `error.details.kind` and, for HTTP or invalid-response errors, `error.details.status`. Error messages do not include credentials or response bodies.

### API keys

Create a local API key in the [Homey Web App](https://my.homey.app/) using the smallest required permissions. Local API keys do not require an OAuth callback URL. See [Homey's API key guide](https://support.homey.app/hc/en-us/articles/8178797067292-Create-and-use-API-Keys-on-Homey-Pro). The initial target is a Homey Pro with local API-key support; compatibility beyond tested hardware is not claimed.

The local API spec declares `homey.device.readonly` for device reads, `homey.zone.readonly` for zone listing, and `homey.device.control` for capability writes. Minimum key permissions remain unverified on hardware.

Keep keys on a trusted backend, never in a public browser bundle. For a single-light dashboard, expose only the allowed device and operations through your own backend. Plain HTTP on a LAN is not encrypted; use a trusted network or verified HTTPS when available.

## Development

Use Bun 1.4.3 for development:

```sh
bun install --frozen-lockfile
bun run check
bun run build
bun run verify:package
bun run docs
```

Open `out/api-docs/index.html` after running `bun run docs`. TypeDoc builds the public API reference from `src/index.ts` and its TSDoc comments. CI generates it on pushes and pull requests and attaches it as the `api-docs` artifact; there is no public site deployment. TypeDoc is development-only, and TypeScript is pinned to 6.0.3 for compatibility with it.

Oxlint and Oxfmt enforce lint and formatting; `tsc` checks types and emits ESM and declarations. `dev` watches type checks; `test:watch` watches offline tests. `check` runs format verification, lint, typecheck and `bun test`. CI tests the packed ESM in Bun 1.4.3 and type-checks the quick start against the packed declarations.

The [device manager](src/managers/devices.ts) binds validated snapshots to the client. [Capability validators](src/capabilities.ts) own the supported value rules, and the [transport](src/transport.ts) handles requests, timeouts, and errors. See the [API evidence ledger](docs/api-evidence.md) for which behavior is documented, observed on hardware, or only tested with mocks.

## API discovery

Probe supports only three GET operations, one request per invocation. Start offline:

```sh
bun run probe --list
bun run probe --operation devices.list
```

Create a private `.env` from `.env.example` if one does not already exist: `(umask 077; cp -n .env.example .env)`. Set `HOMEY_ADDRESS` to your trusted local HTTP(S) origin, `HOMEY_API_KEY` to a least-privilege read-only key, and `HOMEY_DEVICE_ID` to the selected device's ID for `devices.get`. Only run live probes for a Homey and operation you authorize:

```sh
bun run probe --operation devices.list --live
bun run probe --operation devices.get --live
bun run probe --operation zones.list --live --timeout-ms 15000
```

By default a live run saves private status/timing metadata and, on successful JSON, a sanitized fixture under `.probe/`. `--raw` additionally saves parsed private JSON, including JSON error bodies. For permission checks, use `--live --verify-only` instead: it validates the response in memory and reports success or failure without saving a capture. No redirects, retries or discovery. Nothing in `.probe/` should be shared as-is. Review fixtures before promoting them; use the same private seed for consistent IDs across captures. See the [API evidence ledger](docs/api-evidence.md) for upstream findings and `bun run generate` for local route inventory usage.

## Upstream references

- [Homey Web API](https://api.developer.homey.app/)
- [HTTP specification](https://api.developer.homey.app/http-and-socket.io/http-specification)
- [Official SDK](https://github.com/athombv/node-homey-api)
- [Homey shared definitions](https://github.com/athombv/node-homey-lib)

## License

The original SDK code is licensed under the [MIT License](LICENSE). This independent project is not affiliated with or endorsed by Athom, and does not redistribute Athom's SDK or capability catalog.
