# Capability guide

Use `device.capabilities` to see the exact IDs a paired device reports. For the wider catalog, browse [Homey's built-in capability reference](https://apps-sdk-v3.developer.homey.app/tutorial-device-capabilities.html) or generate a grouped Markdown index locally.

## Typed reads without setup

These base IDs work with `device.peek()` (snapshot) and `device.get()` (fresh request) without a local catalog. Dotted variants such as `measure_temperature.inside` use the same value type and match the exact device ID.

| Group                    | Capability IDs                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Lighting and switches    | `onoff`, `dim`, `light_hue`, `light_mode`, `light_saturation`, `light_temperature`                                     |
| Security and presence    | `alarm_contact`, `alarm_motion`                                                                                        |
| Safety and device alerts | `alarm_co`, `alarm_safety`, `alarm_smoke`, `alarm_stuck`, `alarm_water`                                                |
| Climate and environment  | `measure_co2`, `measure_humidity`, `measure_luminance`, `measure_temperature`, `target_temperature`, `thermostat_mode` |
| Power and batteries      | `alarm_battery`, `measure_battery`, `measure_power`, `meter_power`                                                     |
| Window coverings         | `windowcoverings_state`                                                                                                |

Writes remain limited to the six lighting and switch IDs above. Device support and write permissions are separate from catalog coverage. For arbitrary or app-defined IDs, use `device.peekCustom(id)` or `device.getCustom(id)` and narrow the resulting `unknown`.

## Generate the full grouped list

Run from the repository root, pointing to your local copy of the `homey-lib` definitions:

```sh
bun scripts/generate-capabilities.ts \
  /path/to/homey-lib/assets/capability/capabilities \
  docs/capabilities.local.md
```

The pinned `homey-lib` 2.54.0 catalog produces 184 IDs, grouped by purpose, with each ID's value type. The generated file is gitignored and not distributed. To regenerate, choose a new path or remove the old output first; the generator never overwrites an existing file.

To enable typed reads for those IDs, follow [Full built-in capability typing](../README.md#full-built-in-capability-typing). Generating Markdown alone does not change the SDK's read coverage.
