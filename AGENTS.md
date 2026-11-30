# AGENTS.md

Instructions for contributors and coding agents working on homey-ts.

## Project intent

Build an unofficial, local-first, TypeScript-first Homey Web API SDK. Read DESIGN.md and IMPLEMENTATION_PLAN.md before changing the architecture or public API. README examples describe the intended API until implementation is verified. Keep these documents aligned with the actual code and mark unimplemented features clearly.

## Toolchain

- Use Bun for installing packages, running scripts and tests. Commit `bun.lock` and pin the Bun version in CI.
- Use Oxlint and Oxfmt; do not introduce ESLint or Prettier in parallel.
- Use TypeScript's compiler for explicit type checking and declarations. Passing Bun tests is not a substitute for checking types.
- Use ESM and standard runtime APIs. Bun-specific APIs belong in development scripts and tests, not published library code.
- Do not add runtime dependencies without a concrete reason and discussion of the tradeoff. Never add `homey-api` to the runtime client.

### Expected commands (after scaffolding)

```sh
bun install
bun run lint          # oxlint .
bun run format        # oxfmt .
bun run format:check  # oxfmt --check .
bun run typecheck     # tsc --noEmit
bun run test          # bun test, rooted at tests/
bun run build         # tsc -p tsconfig.build.json
bun run verify:package # build first; verify a local tarball in Bun and Node
```

Run relevant checks before declaring a task complete. If a command is unavailable or fails, report the exact blocker rather than claiming success. Use a focused test while iterating and run the complete offline suite before finishing. Do not silently change tool versions or regenerate unrelated files.

## TypeScript conventions

- Strict mode, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `useUnknownInCatchVariables`, `verbatimModuleSyntax`.
- No explicit `any`, unsafe double casts, broad suppression directives or non-null assertions to hide missing evidence in library code.
- External JSON starts as `unknown`. Decode it before returning a typed public value. Preserve meaningful missing vs null distinctions.
- Prefer inference, discriminated unions, generics where useful, and `import type` for type-only imports. Use explicit exported contracts; avoid overengineered abstractions.
- Keep known capability keys correlated with their value types. A generic string overload must not silently accept incorrect known values. Use an explicit custom-capability method.
- Test type contracts with positive and negative compilation cases. A type assertion is not a runtime validation strategy.

## API evidence policy

Do not invent an endpoint, field, enum, permission scope, or response contract. Consult the official Web API docs, pin upstream specification versions when inspected, and use reviewed fixtures. Treat SDK-generated declarations and single-device samples as incomplete evidence.

For every new API operation, record the route, method, source, permission, firmware/model where observed, response status/shape, fixture and remaining uncertainty in the evidence ledger. If docs and observations disagree, document the discrepancy; do not widen or narrow types blindly. Keep generated files deterministic and edit the generator instead of its output. Check licenses before copying upstream data or code.

## Live probing and safety

- Normal tests must never contact a real Homey. Mock fetch or use a local test server. Keep live scripts outside default test discovery.
- Never run a live probe without explicit operator authorization for the target and operation. An existing `.env` file or token is not authorization.
- Default probes to an explicit GET allowlist, finite timeouts, low request rate, no redirects and no network discovery. Never sweep unknown routes.
- Writes require separate approval, a specific test device and capability, a known safe value and a restoration plan. Do not execute flows, reset devices, change locks, alarms, thermostats, or other consequential settings in discovery.
- Owner constraint: no real device changes in normal testing. Only the specific test light designated privately by the owner is eligible for a future, strictly necessary write test, with separate explicit approval. Bootstrap probes are GET-only.
- Do not print, commit, transmit to third parties, or expose API keys, raw responses, device names, network details or other household data. Keep raw captures local and gitignored. Sanitize recursively and manually review before committing fixtures.
- Preserve fixture structure, value types, nulls and consistent synthetic ID references. Do not preserve private identifiers embedded in map keys or URI strings. Prefer synthetic fixtures for sensitive endpoints.
- Never disable TLS verification or forward authorization to a different origin. Do not put credentials in URL parameters or browser bundles.

## Testing and design discipline

Keep transport logic centralized. Inject fetch rather than mocking global internals unnecessarily. Encode IDs as path segments. Handle HTTP errors, malformed JSON, empty permitted responses, timeouts and aborts distinctly. No automatic retries of writes. Test failures as thoroughly as successes.

Keep the core SDK portable and small. Do not introduce cloud OAuth, realtime or unrelated managers into v0.1 unless the plan is explicitly revised. The SDK is not a per-device security boundary; consumers must enforce authorization themselves.

For each change, report the implementation, tests executed, outstanding uncertainty and any public API change. Never claim that live hardware or an npm artifact was verified when only offline tests ran. Do not publish, push, tag releases or run destructive commands without explicit approval.
