# Design: homey-ts

Status: device and capability reads and zone listing implemented; writes proposed | Scope: local REST SDK first

## 1. Context and constraints

The motivating application is a restricted dashboard for one color-capable Hue light connected to Homey Pro. The user has successfully called the local device endpoint after correcting the IP address. This is evidence of connectivity, not a complete API contract. The SDK should generalize that working approach without replicating the entire official SDK at launch.

Use Bun for development, Oxlint and Oxfmt for code quality, strict TypeScript for contracts, and standard fetch for runtime portability. No dependency on `homey-api` in the core. Prefer ESM-only initially; Node.js 22+ and Bun are proposed support targets, subject to CI verification. Browser compatibility is not a security guarantee and is not an initial supported deployment target.

## 2. Scope and non-goals

Initial scope: local API key, list/get devices, inspect capabilities and current values, list zones, typed transport errors and cancellation. Setting known capability values is proposed, not implemented. Flows, logic and insights follow evidence and demand. OAuth, discovery, cloud routing, realtime subscriptions, app SDK functionality and the dashboard UI are out of scope for v0.1.

## 3. Architecture

The private ESM entry point exports the read-only client. The separate Bun discovery tooling preserves evidence without passing it through the SDK decoder.

```text
src/
  index.ts                 public exports
  client.ts                Homey composition root
  transport.ts             fetch, headers, timeout, errors
  errors.ts
  managers/devices.ts
  managers/zones.ts
  types/device.ts
  types/capability.ts      read types; write types planned
  internal/decode-device.ts  boundary validation
  generated/              only after generator is justified
scripts/
  probe.ts                 Bun-only, explicit live calls
  discovery/               GET allowlist, transport, captures, fixture sanitizer
  generate.ts              local route inventory, independent of live allowlist
fixtures/
  devices/                reviewed, synthetic or sanitized JSON
  manifest.json
  README.md
tests/
  unit/
  types/
  integration/            offline tests by default
  live/                   opt-in; excluded from normal test discovery
```

Managers depend on a small internal transport interface, not on global state. Inject fetch for tests. The client owns a base address, credentials and configuration; creating it performs no network request. No persistent device cache or mutable singleton in the initial release.

## 4. Read-only API

```ts
interface HomeyOptions {
  address: string;
  token: string;
  timeoutMs?: number;
  fetch?: HomeyFetch;
}

interface RequestOptions {
  signal?: AbortSignal;
}

interface DevicesManager {
  list(options?: RequestOptions): Promise<readonly HomeyDevice[]>;
  get(id: string, options?: RequestOptions): Promise<HomeyDevice>;
}

interface ZonesManager {
  list(options?: RequestOptions): Promise<readonly HomeyZone[]>;
}
```

Use one naming style across managers: list, get, create, update, delete where meaningful. The device list normalizes the observed ID-keyed response to an array; no implicit network call for each entry. Preserve IDs and documented fields. A separate raw endpoint or collection accessor may be added only with a use case. Custom capability writes are explicit so a permissive string overload cannot silently defeat known-capability typing.

Device snapshots preserve optional `zone` and `available` fields. Consumers can join `device.zone` to `zone.id` locally. The client does not verify the reference, and a reported availability flag is not a fresh reachability check.

## 5. HTTP contract and transport

Read routes and response envelopes were observed on one Homey Pro; compatibility across firmware and write behavior remain unverified. See [API evidence](docs/api-evidence.md).

| Operation      | Method | Path                                                       | Expected response (unverified shape) |
| -------------- | ------ | ---------------------------------------------------------- | ------------------------------------ |
| List devices   | GET    | `/api/manager/devices/device`                              | ID-keyed object                      |
| Get device     | GET    | `/api/manager/devices/device/:id`                          | Device object                        |
| List zones     | GET    | `/api/manager/zones/zone`                                  | ID-keyed object                      |
| Set capability | PUT    | `/api/manager/devices/device/:id/capability/:capabilityId` | Empty or JSON acknowledgement        |

Use `Authorization: Bearer <token>` for local keys; send JSON `{ "value": ... }` for writes. Confirm exact response status, envelope and error shape per endpoint. Encode path segments independently. Validate the base URL (http/https, no embedded credentials, query or fragment; initially origin only). Do not follow redirects automatically, to avoid forwarding credentials. Support caller cancellation and a finite default timeout (proposed 10 s); preserve abort versus timeout distinctions. Do not retry writes automatically; v0.1 performs no automatic retries at all. No token in error text, logs or URLs. Avoid sending content-type on bodyless GETs.

Parse successful JSON as `unknown`, then decode at the boundary. Handle empty successful responses only where allowed by the contract; distinguish malformed JSON from an empty body. Check HTTP status before returning data. Limit and sanitize diagnostic error bodies; never expose raw bodies by default. Transport errors include HTTP status, operation and safe message, with discriminants for HTTP, network, timeout, abort and invalid response. A decode failure must not be presented as a successful response.

## 6. Type design

Separate wire shapes from public normalized models. Treat all examples below as hypotheses until verified. A minimal device model should represent id, name, class, availability, capabilities and capability metadata, with optional/null distinctions justified by samples and docs. Do not assume every app exposes every property. Unknown extra fields must not break forward compatibility; do not make unknown fields part of the stable public API accidentally.

```ts
export interface WritableCapabilityMap {
  onoff: boolean;
  dim: number;
  light_hue: number;
  light_saturation: number;
  light_temperature: number;
  light_mode: "color" | "temperature";
}

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };
```

Capability maps encode value type, not proof that a device supports the capability. Distinguish readable and writable capabilities; sensors and alarms must not automatically become writable. Read values can be absent, null, or unknown; preserve distinctions where observed. Validate finite numbers, known enumerations, and per-capability constraints (e.g. 0–1 for dim if verified). Check device support and `setable` metadata at runtime when available, without requiring an extra implicit request for every write; otherwise rely on the server and surface its error. Extension via declaration merging may add compile-time names but does not automatically register validators. Unknown custom capabilities retain JSON value types, not `any`.

Typed reads use reviewed standard IDs and validate reported values. Dotted sub-capabilities reuse the base ID's value validator but look up the exact reported key. Do not use product catalogs or driver declarations as proof of support on a paired device.

`isReadableCapabilityId` narrows a discovered string for the typed reader. It shares ID recognition with `getCapabilityValue` and does not inspect any device.

`getCapabilityIds` and `hasCapability` use the device's reported list or, if that list is absent, the capability state map. They do not infer support from the device class, the current value, or `setable`. This precedence is SDK policy, not an assertion that all firmware reports both fields consistently.

Use strict compiler settings including `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `useUnknownInCatchVariables`, and `verbatimModuleSyntax`. Prefer discriminated unions and small decoders over unchecked casts. A generic `request<T>()` alone is not validation. Zero runtime dependencies is a design target; reconsider if maintaining reliable decoders becomes costly.

## 7. Evidence and generation

Use official docs for route intent, permissions and documented semantics; use actual sanitized payloads for observed wire behavior. Inspect version-pinned official SDK specifications and shared capability metadata only after checking license and redistribution terms. They may help enumerate operations but are not necessarily full response schemas.

The official CLI merges local and cloud specifications and adds platform availability; prefer the unmerged local specification for local route analysis. Item schemas are partial evidence and do not specify per-operation HTTP responses. The bootstrap generator emits only a local endpoint inventory with an input digest. No vendored specifications, generated domain contracts or upstream runtime dependencies.

Maintain an endpoint evidence ledger: operation, method/path, source/version, tested Homey model/firmware, permission scope, response status/shape, optional/null fields, fixture reference, confidence and open questions. Mark observations from one device as such. If documentation and observations differ, retain both and test the discrepancy. Never infer a universal type from one Hue light. Generate deterministic capability metadata only once the source and schema are understood; keep generated output separate, versioned and checked for drift. See the implementation plan for safe collection.

## 8. Testing and packaging

Offline tests cover transport, decoders, normalization, errors, URL encoding, credential handling, cancellation, and type inference. Use `bun:test` and compile-time positive/negative examples with `@ts-expect-error` checked by `tsc --noEmit`. Run live probes only via explicit commands. Do not assert exact household device counts or names.

Build portable JavaScript ESM and `.d.ts` using `tsc` (NodeNext resolution and `.js` import specifiers in source). Use separate build and test configs; exclude Bun-only scripts/tests from published output. Publish `dist`, README and license; define package exports and types. Test the packed artifact in Bun and Node, not just source imports. Use semver, changelog, pinned CI toolchain and lockfile. No claimed compatibility without a passing test.

## 9. Security and extension points

API keys can grant broad access; the SDK itself is not a per-device authorization boundary. A dashboard backend must enforce an allowlisted device ID, operation and value validation, and appropriate network/authentication protections. Probe scripts must avoid discovery scans, arbitrary routes and unintended writes. Use only a Homey the operator is authorized to access.

Realtime later belongs in a separate optional entry point/package using the documented Socket.IO protocol, with explicit subscription lifecycle, reconnect behavior and typed events. OAuth later belongs in a separate authentication layer. Do not force either dependency into local REST consumers.

## 10. References and unresolved decisions

- https://api.developer.homey.app/http-and-socket.io/http-specification
- https://api.developer.homey.app/http-and-socket.io/socket.io-specification
- https://athombv.github.io/node-homey-api/
- https://github.com/athombv/node-homey-lib

Open: npm name availability, licensing, exact wire schemas, permission granularity, model/firmware support, local HTTPS behavior, response validation depth, and upstream generation rights. All proposed signatures are provisional until v0.1 acceptance tests pass.
