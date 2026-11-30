# Changelog

## Unreleased

- Add a private, read-only ESM client for local Homey Web API keys: list and get devices, and list zones.
- Expose reported device availability, zone IDs, capability IDs, and raw capability states.
- Enumerate reported capability IDs, check presence, and read validated values for selected standard IDs, including dotted sub-capabilities. Custom values remain `unknown`.
- Provide typed request errors, cancellation, timeouts, and bounded JSON response reads.
- Generate public API reference with TypeDoc. Verify the local tarball and README example offline.

No capability writes, cloud authentication, or realtime subscriptions. Nothing has been published.
