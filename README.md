# homey-ts

**Homey, without the `any`.**

An unofficial, local-first TypeScript SDK for the Homey Web API. Built with Bun, Oxlint and Oxfmt; designed for standard JavaScript runtimes.

> Status: discovery bootstrap. The ESM entry point intentionally exports nothing. The proposed client below is not implemented or published. The npm registry returned 404 for `homey-ts` during bootstrap; this does not reserve the name.

## Goals

- Strict, inferred types for devices, capabilities and API operations.
- Native `fetch`, no runtime dependencies for the initial REST client.
- Local API-key authentication without OAuth setup.
- Types informed by documentation and sanitized real-device responses.
- Predictable errors, explicit cancellation and a small public API.

## Intended usage

Once published (name pending):

```sh
bun add homey-ts
```

```ts
import { Homey } from "homey-ts";

const homey = new Homey({
  address: "http://192.168.1.100",
  token: process.env.HOMEY_API_KEY!, // validate configuration in production
});

const devices = await homey.devices.list();
const lights = devices.filter((device) => device.class === "light");
console.table(lights.map(({ id, name }) => ({ id, name })));

const light = await homey.devices.get("your-device-id");
await homey.devices.setCapability(light.id, "onoff", true);
await homey.devices.setCapability(light.id, "dim", 0.5);
```

Known capability IDs should infer their value types; invalid combinations such as `setCapability(id, "dim", "bright")` should fail compilation. The device's actual support for a capability still needs runtime checking.

Create a local API key in the [Homey Web App](https://my.homey.app/) using the smallest required permissions. Local API keys do not require an OAuth callback URL. See [Homey's API key guide](https://support.homey.app/hc/en-us/articles/8178797067292-Create-and-use-API-Keys-on-Homey-Pro). The initial target is a Homey Pro with local API-key support; compatibility beyond tested hardware is not claimed.

Keep keys on a trusted backend, never in a public browser bundle. For a single-light dashboard, expose only the allowed device and operations through your own backend. Plain HTTP on a LAN is not encrypted; use a trusted network or verified HTTPS when available.

## Development

Use Bun 1.4.3 for development:

```sh
bun install --frozen-lockfile
bun run check
bun run build
bun run verify:package
```

Bun is the development runtime, not a consumer requirement. Oxlint and Oxfmt enforce lint and formatting; `tsc` checks types and emits ESM and declarations. `dev` watches type checks; `test:watch` watches offline tests. `check` runs format verification, lint, typecheck and offline tests. CI also packs the ESM scaffold and verifies it using Bun and Node.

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

Each run saves private status/timing metadata and, on successful JSON, a sanitized fixture under `.probe/`. `--raw` additionally saves parsed private JSON, including JSON error bodies. No redirects, retries or discovery. Nothing in `.probe/` should be shared as-is. Review fixtures before promoting them; use the same private seed for consistent IDs across captures. See the [API evidence ledger](docs/api-evidence.md) for upstream findings and `bun run generate` for local route inventory usage.

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for the discovery workflow and [DESIGN.md](DESIGN.md) for contracts and architecture. [AGENTS.md](AGENTS.md) defines contributor and coding-agent rules.

## Roadmap

- v0.1: local REST transport, device discovery, capability reading and writing.
- v0.2: additional managers, generated capability metadata and broader compatibility evidence.
- Later: optional Socket.IO realtime support, OAuth and remote access.

## Upstream references

- [Homey Web API](https://api.developer.homey.app/)
- [HTTP specification](https://api.developer.homey.app/http-and-socket.io/http-specification)
- [Official SDK](https://github.com/athombv/node-homey-api)
- [Homey shared definitions](https://github.com/athombv/node-homey-lib)

Independent project; not affiliated with or endorsed by Athom. License to be selected before public distribution; upstream materials must be reviewed before reuse.
