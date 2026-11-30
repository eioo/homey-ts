# homey-ts

**Homey, without the `any`.**

An unofficial, local-first TypeScript SDK for the Homey Web API. Built with Bun, Oxlint and Oxfmt; designed for standard JavaScript runtimes.

> Status: private pre-release. Device list, get, capability reads, and zone listing are implemented. Writes are not exposed. Nothing has been published.

## Goals

- Strict, inferred types for devices, capabilities and API operations.
- Native `fetch`, no runtime dependencies for the initial REST client.
- Local API-key authentication without OAuth setup.
- Types informed by documentation and sanitized real-device responses.
- Predictable errors, explicit cancellation and a small public API.

## Read-only client

The package is not on npm. Build locally with `bun run build`; use the ESM entry point from source in this workspace or a locally packed copy in another project.

```ts
import {
  getCapabilityIds,
  getCapabilityValue,
  hasCapability,
  Homey,
  isReadableCapabilityId,
} from "homey-ts";

const { HOMEY_ADDRESS: address, HOMEY_API_KEY: token } = process.env;
if (!address || !token) throw new Error("Set HOMEY_ADDRESS and HOMEY_API_KEY.");
const homey = new Homey({ address, token });

const devices = await homey.devices.list();
const lights = devices.filter((device) => device.class === "light");
console.table(lights.map(({ id, name }) => ({ id, name })));

const light = await homey.devices.get("your-device-id");
const on = getCapabilityValue(light, "onoff"); // boolean | null | undefined
const supportsDimming = hasCapability(light, "dim");
const brightness = getCapabilityValue(light, "dim"); // number | null | undefined
const typedIds = getCapabilityIds(light).filter(isReadableCapabilityId);

const zones = await homey.zones.list(); // Each zone may have a parent ID or explicit null.
const room = zones.find((zone) => zone.id === light.zone);
```

`device.zone` is the reported zone ID; it may be omitted or not match the zone list. `device.available` is the reported availability for that snapshot: `false` is distinct from an omitted value. Neither field triggers another request.

Construction does not make a request. Each method takes optional `{ signal }` for cancellation and uses the configured `timeoutMs` (10 seconds by default). On request failure, narrow `error instanceof HomeyError`, then check `error.details.kind` and, for HTTP or invalid-response errors, `error.details.status`. Error messages do not include credentials or response bodies.

`getCapabilityValue` reads the last value reported in the device response, without another request. It preserves explicit `null`; `undefined` means missing or unrecognized for the known ID. Use `device.capabilityStates?.get(id)` for flags and raw values. Custom capability values remain `unknown` until you narrow them.

`getCapabilityValue` covers selected lighting, alarms, sensors, thermostat modes, window-covering states, and energy readings. It accepts standard dotted IDs such as `measure_temperature.inside` and `meter_power.exported`, looking up the exact ID without falling back to the base.

Use `getCapabilityIds` to enumerate reported features and `hasCapability` to check for one exact ID. Both use the reported list, or state keys if the list is missing, and include custom IDs. An empty list takes precedence over state keys. Presence does not guarantee a current value or permission to write. Neither helper makes a request.

To read capabilities discovered at runtime, narrow the ID with `isReadableCapabilityId(id)` before calling `getCapabilityValue`. This guard only recognizes IDs that this SDK can validate; use `device.capabilityStates?.get(id)?.value` for other reported IDs. See [Homey's built-in capability reference](https://apps-sdk-v3.developer.homey.app/tutorial-device-capabilities.html) for the wider catalog.

Create a local API key in the [Homey Web App](https://my.homey.app/) using the smallest required permissions. Local API keys do not require an OAuth callback URL. See [Homey's API key guide](https://support.homey.app/hc/en-us/articles/8178797067292-Create-and-use-API-Keys-on-Homey-Pro). The initial target is a Homey Pro with local API-key support; compatibility beyond tested hardware is not claimed.

The local API spec declares `homey.device.readonly` for device reads and `homey.zone.readonly` for zone listing. Successful live checks used a key with access to all endpoints. Minimal API-key permissions remain unverified for both device and zone reads.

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

Bun is the development runtime, not a consumer requirement. Oxlint and Oxfmt enforce lint and formatting; `tsc` checks types and emits ESM and declarations. `dev` watches type checks; `test:watch` watches offline tests. `check` runs format verification, lint, typecheck and offline tests. The CI workflow tests the packed ESM in Bun 1.4.3 and Node 22 and type-checks the read-only example against the packed declarations.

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

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the discovery workflow and [DESIGN.md](DESIGN.md) for contracts and architecture. [AGENTS.md](AGENTS.md) defines contributor and coding-agent rules.

## Roadmap

- First private milestone: local read-only REST client for devices, capabilities, and zones.
- Later: capability writes and additional managers after separate evidence review. Catalog generation depends on confirmed redistribution terms.
- Later: optional Socket.IO realtime support, OAuth and remote access.

## Upstream references

- [Homey Web API](https://api.developer.homey.app/)
- [HTTP specification](https://api.developer.homey.app/http-and-socket.io/http-specification)
- [Official SDK](https://github.com/athombv/node-homey-api)
- [Homey shared definitions](https://github.com/athombv/node-homey-lib)

Independent project; not affiliated with or endorsed by Athom. License to be selected before public distribution; upstream materials must be reviewed before reuse.
