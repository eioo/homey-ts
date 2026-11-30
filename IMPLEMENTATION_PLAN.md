# Implementation plan: homey-ts

Status: bootstrap, device and capability reads, zone listing, and TypeDoc generation implemented. Device list/get and zone list observations are in the evidence ledger. Writes remain pending.

## Phase 0 — Bootstrap

- [ ] Finalize release name and license. npm lookup returned 404; package remains private and unlicensed.
- [x] Initialize Bun and ESM, pin dependencies and CI Bun version, and configure strict type checks and declaration builds.
- [x] Add separate source, discovery, fixture, test and evidence directories; ignore secrets and captures.
- [x] Configure offline CI and verify a local tarball's JS and declaration exports. Live probes are scripts, not tests.

Bootstrap commands:

```sh
bun install --frozen-lockfile
bun run check
bun run build
bun run verify:package
```

Exit gate: all offline checks pass on a clean checkout, no real Homey needed.

## Phase 1 — API discovery (highest priority)

### 1A. Establish sources and endpoint inventory

- [x] Inspect pinned `homey`, `homey-api` and `homey-lib` releases, including CLI schema commands, in an isolated project. See [API evidence](docs/api-evidence.md) for versions, documentation, licensing and remaining gaps.

Example inspection commands (development-only, not a dependency):

```sh
npm view homey-api version license
npm pack homey-api@<verified-version> --ignore-scripts
# Inspect archive names before extracting into an isolated local directory.
tar -tzf homey-api-*.tgz
```

Use a temporary gitignored directory; replace the placeholder with a real pinned version. The npm CLI is an optional inspection utility here, not the project's package manager; Bun remains the project toolchain.

### 1B. Build a minimal safe probe harness

Implement `scripts/probe.ts` independently of the SDK so early decoding assumptions cannot obscure real wire behavior. Use native fetch and Bun's script runner. A local `.env` can hold:

```dotenv
HOMEY_ADDRESS=http://192.168.1.100
HOMEY_API_KEY=
HOMEY_DEVICE_ID=
```

Never commit populated values. Use a trusted network and verified HTTPS where supported. Validate the target URL and prevent redirects. Fail closed on missing configuration. No automatic subnet scan, endpoint guessing, or arbitrary CLI path input.

Implemented CLI contract:

```sh
bun run probe --help
bun run probe --operation devices.list --live
bun run probe --operation devices.get --live
```

The `--live` flag is an explicit opt-in; `devices.get` uses the explicitly configured test device. Default invocation prints the plan and performs no network calls. Add a low request-rate ceiling, timeout, response size limit, and stop on authentication failures. Save status, content type, elapsed time and parsed body to a restricted local capture directory, never headers containing credentials. Do not log full bodies to stdout. Make raw capture optional and use restrictive file permissions where available.

Illustrative manual request for the owner on their authorized device (shell environment already loaded):

```sh
curl --silent --show-error --max-time 10 \
  -H "Authorization: Bearer $HOMEY_API_KEY" \
  "$HOMEY_ADDRESS/api/manager/devices/device" \
  -o .probe/devices.local.json
```

Create `.probe/` first and keep it ignored. The curl response is raw private household data; do not paste it into public issues or commit it. The eventual script should report HTTP status separately and sanitize before any export. Shell-expanded headers may be visible to local process inspection; prefer the probe script for regular use.

### 1C. Probe matrix

| Priority | Candidate operation           | Method / candidate route                                       | Evidence to collect                                                        |
| -------- | ----------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------- |
| P0       | List devices                  | GET `/api/manager/devices/device`                              | Map vs array, empty map, keys, device fields                               |
| P0       | Get selected device           | GET `/api/manager/devices/device/:id`                          | Full shape vs list entry, capability metadata, values                      |
| P0       | Get nonexistent device        | GET same route with a synthetic nonexistent ID                 | Error status and safe error structure                                      |
| P0       | Set selected light capability | PUT `/api/manager/devices/device/:id/capability/:capabilityId` | Request body, acknowledgement, read-back behavior; separate write approval |
| P1       | List zones                    | GET `/api/manager/zones/zone` (verify)                         | Zone references and hierarchy                                              |
| P1       | List flows / advanced flows   | Verify exact routes first                                      | Shape, optional fields; sensitive data, no execution                       |
| P2       | Logic / insights              | Verify exact routes first                                      | Types, ranges, pagination and privacy constraints                          |

Only device list/get and zone list are allowlisted. Later reads require route confirmation and operator opt-in. There is no separate error endpoint or write command. Use offline synthetic error fixtures for cases that cannot be observed safely.

For permission checks, `--live --verify-only` validates the response against the current SDK projection without saving a capture. A successful decode is evidence for that operation and hub, not a complete response schema.

Collect samples across the Hue light and other explicitly permitted device classes. One light cannot establish optionality, nullability or all capability types. Compare list vs individual device, available vs unavailable where naturally observed, standard and custom capabilities, and firmware/model differences if more testers contribute. Do not force devices offline to collect samples.

### 1D. Sanitize and derive types

- [x] Build `scripts/discovery/sanitize.ts` with deterministic, seed-keyed aliases for device/zone IDs and custom capability keys. Drop non-allowlisted fields; replace arbitrary strings and dynamic keys recursively, including URI text. Neutralize state values except reviewed enum literals and capability metadata. Preserve container shapes and nulls where retained. Captures remain private pending review.
- [ ] Preserve structural distinctions: null vs missing, arrays vs maps, enum literals, number vs string, consistent relations and capability keys. Record fields removed or transformed so sanitization does not create false schema evidence.
- [x] Review committed synthetic fixtures; keep raw captures, their metadata, and fixture seeds out of the repository and tarball.
- [ ] Record model/firmware, source version, operation, status, permissions, fixture path, transformations, and confidence in a fixture manifest. No household identifiers in metadata.
- [x] Inventory projected fields and observed kinds for all three GETs, without publishing household counts. See [the evidence ledger](docs/api-evidence.md#read-projection-field-inventory).
- [ ] Define wire types and decoders only after reviewing evidence. Explicitly label fields that are documented, observed only, or unknown. Unknown fields should be forward-compatible; invalid known required fields should fail decoding.

Illustrative evidence row (not an actual probe result):

| Operation    | Field             | Source          | Observed shape | Decision                           | Status     |
| ------------ | ----------------- | --------------- | -------------- | ---------------------------------- | ---------- |
| devices.list | `capabilitiesObj` | Pending fixture | Pending        | Do not assume required or non-null | Unverified |

Exit gate: real sanitized list/get samples from the authorized Homey, reviewed fixture manifest, endpoint ledger, and documented unanswered questions. If hardware is unavailable, continue with clearly marked synthetic fixtures; do not claim live verification.

## Phase 2 — Transport and errors

- [x] Implement client configuration and an injectable GET transport with origin validation, path encoding and bearer authentication.
- [x] Implement timeout, caller cancellation, status handling, body size limit and empty-body policy. Do not expose HTTP error bodies.
- [x] Decode unknown JSON through endpoint-specific decoders; expose typed errors without credentials or raw sensitive content.
- [x] Test network failures, 401/403/404/429/5xx, invalid JSON, empty body, abort, timeout, redirects and URL encoding with mocked fetch.

Exit gate: all transport tests pass and error paths do not leak the token.

## Phase 3 — Devices and capabilities

- [x] Implement `homey.devices.list()` and `.get(id)` using the reviewed device projection; normalize the device map and preserve missing fields versus nullable notes.
- [x] Decode capability state maps and expose reviewed typed reads for standard IDs; leave custom values `unknown`.
- [x] Expand standard reads and support exact dotted sub-capability keys without model-specific assumptions.
- [x] Expose a local capability presence check; test on/off-only and dimmable lights independently.
- [x] Narrow discovered IDs against reviewed readers and cover additional sensor and mode values.
- [x] Enumerate reported capability IDs with the same precedence as the presence check.
- [ ] Define a separate writable capability map once writes are in scope.
- [ ] Implement `setCapability` with correlated types, runtime range/enum checks, and explicit `setCustomCapability` escape hatch.
- [x] Test list/get decoding, missing/extra fields, custom capabilities, invalid read values and compile-time mismatches.
- [ ] Perform an opt-in write test only on the designated non-critical Hue light: read current state, agree on one safe change, send one write, read back with bounded polling if needed, restore approved prior state in cleanup, and verify restoration. Stop if state changed externally, restore is unsafe, or preconditions fail. Report any restoration failure to the operator. Do not assume cleanup can always undo physical side effects.

Read-only exit gate: the dashboard can list and identify its light, check reported support, and read the available power/brightness/color values. Writes are a separate milestone. No promise of universal device support.

## Phase 4 — Broaden coverage and generate where useful

- [x] Add zone listing from the observed response, with synthetic fixtures and offline tests.
- [x] Expose reported device zone IDs and availability from the existing list/get endpoints.
- [x] Inventory candidate flow, logic, and insights read routes and privacy considerations without extending the probe allowlist.
- [ ] Expand beyond devices and zones only for a concrete use case, following the evidence gate.
- [x] Review pinned capability metadata and licensing; keep the catalog out of distribution while upstream licensing is unclear.
- [ ] Consider generation and drift checks only after confirming redistribution terms. Keep writable and readable distinctions and record input version/hash and provenance.
- [ ] Consider generating endpoint request definitions; do not assume endpoint inventories contain reliable response schemas. Keep hand-reviewed decoders where evidence is incomplete.

Exit gate: every added public operation has source provenance, fixtures or explicit documented uncertainty, and tests. Generation is repeatable.

## Phase 5 — Package and release v0.1

Phase 4 may follow the first release rather than block it.

- [x] Configure ESM exports and declarations; package only required distribution files.
- [x] Smoke-test the pack in clean Bun and Node consumers and type-check the declarations.
- [x] Generate public HTML API reference with TypeDoc in CI without publishing it.
- [x] Type-check the read-only README example against the packed declarations and document the offline compatibility checks and security guidance.
- [x] Verify tarball paths against an exact allowlist; keep all captures, fixtures, and development scripts out.
- [x] Record the private read-only milestone in `CHANGELOG.md`.
- [ ] Resolve release name and license before public distribution.
- [ ] Obtain explicit approval before actual npm publication or release tagging.

## Later milestones

- Optional Socket.IO module: investigate handshake, events, subscription lifecycle and reconnection using official docs and opt-in event capture.
- OAuth/cloud: separate authentication provider, refresh lifecycle and remote URL selection.
- Broader firmware testing: contributor-safe sanitized fixture intake, compatibility matrix and regression tests.

## Definition of done for any endpoint

- Route and method supported by evidence; permissions and firmware assumptions recorded.
- Request and response types reviewed; runtime decoding handles actual variation.
- Positive, negative and compile-time tests pass; no `any` escape hatch.
- Sensitive data excluded; no unapproved live operation.
- Documentation reflects verified behavior and open limitations.

## Immediate next action

The private read-only client has offline coverage and a verified local tarball. Minimum API-key grants remain unverified because successful live checks used a key with broad access. This limitation does not block local read-only use. Before adding a new read operation, review its evidence and obtain approval for any live request. Publication, write work, and catalog generation remain separate decisions.
