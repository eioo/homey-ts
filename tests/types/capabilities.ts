import { Homey, type HomeyDevice, type HomeyOptions } from "../../src/index.js";

export async function testHandle(light: HomeyDevice, id: "dim" | "onoff") {
  const brightness: number | null = await light.get("dim");
  const on: boolean | null = await light.get("onoff");
  await light.set("dim", 0.75);
  await light.set("onoff", true);
  // @ts-expect-error Capability-specific value types are enforced.
  await light.set("dim", true);
  // @ts-expect-error A value must be correlated with the selected ID.
  await light.set(id, true);
  // @ts-expect-error Sensors are not writable through this interface.
  await light.set("measure_temperature", 21);
  return { brightness, on };
}

export function testSnapshot(device: HomeyDevice, id: string) {
  const dim: number | null | undefined = device.peek("dim");
  const motion: boolean | null | undefined = device.peek("alarm_motion.hall");
  const stuck: boolean | null | undefined = device.peek("alarm_stuck.motor");
  const mode: "auto" | "heat" | "cool" | "off" | null | undefined = device.peek(
    "thermostat_mode.upstairs",
  );
  // @ts-expect-error A known boolean capability cannot be read as a number.
  const wrong: number | null | undefined = device.peek("alarm_motion.hall");
  // @ts-expect-error Arbitrary IDs use peekCustom, not the typed reader.
  device.peek(id);
  // @ts-expect-error A raw value is unknown until narrowed.
  const custom: string = device.peekCustom(id);
  return { dim, motion, stuck, mode, wrong, custom };
}

export async function testCatalog(options: HomeyOptions) {
  const homey = new Homey(options, { demo_enum: ["a", "b"], demo_number: "number" } as const);
  // @ts-expect-error Catalog types cannot be supplied without the runtime catalog.
  new Homey<{ demo_enum: readonly ["a", "b"] }>(options);
  // @ts-expect-error Dotted catalog keys would conflict with suffix lookup.
  new Homey(options, { demo: "number", "demo.mode": "boolean" });
  // @ts-expect-error Base IDs start with a lowercase letter.
  new Homey(options, { _demo: "number" });
  // @ts-expect-error Base IDs have no uppercase letters or hyphens.
  new Homey(options, { demoX: "number", "demo-x": "number" });
  // @ts-expect-error Numeric keys are not base IDs.
  new Homey(options, { 1: "number" });
  new Homey(options, { demo_123: "number" });
  const device = await homey.devices.get("demo");
  const mode: "a" | "b" | null = await device.get("demo_enum.example");
  const measure: number | null | undefined = device.peek("demo_number");
  // @ts-expect-error Read coverage does not extend supported writes.
  await device.set("demo_enum", "a");
  // @ts-expect-error Catalog values are checked by ID.
  const wrong: boolean | null = await device.get("demo_enum");
  // @ts-expect-error Raw fresh values require narrowing.
  const raw: number = await device.getCustom("demo_number");
  return { mode, measure, wrong, raw };
}

export async function testSafetyAlarm(device: HomeyDevice) {
  const safety: boolean | null = await device.get("alarm_safety");
  // @ts-expect-error Typing an alarm for reads does not make it writable.
  await device.set("alarm_safety", true);
  return safety;
}
