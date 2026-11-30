# Implementation plan: homey-ts

Status: offline bootstrap and first owner-authorized read-only captures completed. Device list/get and zone list observations are in the evidence ledger. A minimal internal device decoder is implemented; public transport and manager remain pending.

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

Collect samples across the Hue light and other explicitly permitted device classes. One light cannot establish optionality, nullability or all capability types. Compare list vs individual device, available vs unavailable where naturally observed, standard and custom capabilities, and firmware/model differences if more testers contribute. Do not force devices offline to collect samples.

### 1D. Sanitize and derive types

- [x] Build `scripts/discovery/sanitize.ts` with deterministic, seed-keyed aliases for device/zone IDs and custom capability keys. Drop non-allowlisted fields; replace arbitrary strings and dynamic keys recursively, including URI text. Neutralize state values except reviewed enum literals and capability metadata. Preserve container shapes and nulls where retained. Captures remain private pending review.
- [ ] Preserve structural distinctions: null vs missing, arrays vs maps, enum literals, number vs string, consistent relations and capability keys. Record fields removed or transformed so sanitization does not create false schema evidence.
- [ ] Manually inspect every committed fixture and scan for secrets/identifiers. Prefer minimal synthetic examples derived from observed shapes. Never commit raw captures.
- [ ] Record model/firmware, source version, operation, status, permissions, fixture path, transformations, and confidence in a fixture manifest. No household identifiers in metadata.
- [ ] Produce a field inventory for each endpoint: observed type variants, missing/null counts, candidate type, documentary support, and unresolved questions. Automated schema inference can bootstrap the inventory, not determine the final contract.
- [ ] Define wire types and decoders only after reviewing evidence. Explicitly label fields that are documented, observed only, or unknown. Unknown fields should be forward-compatible; invalid known required fields should fail decoding.

Illustrative evidence row (not an actual probe result):

| Operation    | Field             | Source          | Observed shape | Decision                           | Status     |
| ------------ | ----------------- | --------------- | -------------- | ---------------------------------- | ---------- |
| devices.list | `capabilitiesObj` | Pending fixture | Pending        | Do not assume required or non-null | Unverified |

Exit gate: real sanitized list/get samples from the authorized Homey, reviewed fixture manifest, endpoint ledger, and documented unanswered questions. If hardware is unavailable, continue with clearly marked synthetic fixtures; do not claim live verification.

## Phase 2 — Transport and errors

- [ ] Implement client configuration and a small injectable HTTP transport.
- [ ] Validate base origin, encode path parameters, attach bearer header, handle optional JSON body.
- [ ] Implement timeout, caller cancellation, status handling, safe error parsing and empty-body policy.
- [ ] Decode unknown JSON through endpoint-specific decoders; expose typed errors without credentials or raw sensitive content.
- [ ] Test network failures, 401/403/404/429/5xx, invalid JSON, empty body, abort, timeout, redirects and URL encoding using mocked fetch/local test server. No external traffic in CI.

Exit gate: all transport tests pass and error paths do not leak the token.

## Phase 3 — Devices and capabilities

- [ ] Implement `homey.devices.list()` and `.get(id)` based on Phase 1 fixtures.
- [ ] Normalize the device map to an array; retain capability metadata and meaningful unknown/null states.
- [ ] Define separate readable and writable capability maps; start with verified Hue capability IDs and values.
- [ ] Implement `setCapability` with correlated types, runtime range/enum checks, and explicit `setCustomCapability` escape hatch.
- [ ] Test list/get decoding, missing/extra fields, custom capabilities, invalid values and compile-time mismatches.
- [ ] Perform an opt-in write test only on the designated non-critical Hue light: read current state, agree on one safe change, send one write, read back with bounded polling if needed, restore approved prior state in cleanup, and verify restoration. Stop if state changed externally, restore is unsafe, or preconditions fail. Report any restoration failure to the operator. Do not assume cleanup can always undo physical side effects.

Exit gate: the dashboard use case can list and identify its light, read power/brightness/color metadata, and set supported capabilities; offline tests pass and live results are recorded separately. No promise of universal device support.

## Phase 4 — Broaden coverage and generate where useful

- [ ] Add zones first, then flow/logic/insights reads in separate changes, each following the evidence gate.
- [ ] Evaluate pinned upstream metadata and licensing. Generate capability maps only from verified source definitions plus explicit reviewed overrides. Keep writable and readable distinctions.
- [ ] Emit deterministic output and run regeneration/drift checks in CI. Store input version/hash and provenance, not unlicensed upstream assets.
- [ ] Consider generating endpoint request definitions; do not assume endpoint inventories contain reliable response schemas. Keep hand-reviewed decoders where evidence is incomplete.

Exit gate: every added public operation has source provenance, fixtures or explicit documented uncertainty, and tests. Generation is repeatable.

## Phase 5 — Package and release v0.1

Phase 4 may follow the first release rather than block it.

- [ ] Configure ESM exports and declarations; package only required distribution files.
- [ ] Smoke-test a packed tarball in a clean Bun project and a supported Node project; check TypeScript consumer inference and no Bun-only runtime imports.
- [ ] Validate README examples, package name, license, changelog, security guidance and compatibility claims.
- [ ] Review tarball contents for secrets, fixtures and unnecessary files. Run `bun publish --dry-run` if supported by the installed version.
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

Implement the injectable read-only SDK transport and connect device list/get to the internal decoder using mocked HTTP tests. Keep capability metadata provisional pending further evidence. No real device changes during testing; only the privately designated test light could be considered for a future strictly necessary write test, with separate approval.
