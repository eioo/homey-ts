# Changelog

## 0.1.0 (pending release)

- Add an ESM client for local Homey Web API keys: list and filter devices, get device handles, and list zones.
- Read fresh typed capability values with `device.get()` and write supported light capabilities with `device.set()`. Writes are verified against mocked responses only.
- Expose reported device availability, zone IDs, capability IDs, and raw capability states.
- Use `device.capabilities`, `device.has()`, and `device.peek()` for snapshot reads without extra requests or helper imports. Custom values remain `unknown`.
- Read arbitrary capability IDs with `device.peekCustom()` and `device.getCustom()`. Generate a local catalog for full built-in typing without shipping upstream definitions.
- Provide typed request errors, cancellation, timeouts, and bounded JSON response reads.
- Generate public API reference with TypeDoc. Verify the local tarball and README example in Bun.
- Officially support Bun only; publish to npm with `bun publish` and keep `bun.lock` as the sole lockfile.

No cloud authentication or realtime subscriptions.
