import type { HomeyDevice } from "../../src/index.js";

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
  // @ts-expect-error Arbitrary IDs use capabilityStates, not the typed reader.
  device.peek(id);
  // @ts-expect-error A raw value is unknown until narrowed.
  const custom: string = device.capabilityStates?.get(id)?.value;
  return { dim, motion, stuck, mode, wrong, custom };
}

export async function testSafetyAlarm(device: HomeyDevice) {
  const safety: boolean | null = await device.get("alarm_safety");
  // @ts-expect-error Typing an alarm for reads does not make it writable.
  await device.set("alarm_safety", true);
  return safety;
}
