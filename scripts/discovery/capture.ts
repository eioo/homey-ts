import { randomBytes } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { json } from "./json.js";
import { sanitize } from "./sanitize.js";
import type { ProbeResult } from "./http.js";

async function verifyPrivate(path: string, kind: "directory" | "file") {
  const info = await lstat(path);
  if (
    (kind === "directory" ? !info.isDirectory() : !info.isFile()) ||
    (process.platform !== "win32" && ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.()))
  ) {
    throw new Error(
      "Unsafe permissions in .probe. Use a private directory (0700) and seed file (0600).",
    );
  }
}

async function fixtureSeed(root: string) {
  const path = `${root}/fixture-seed`;
  try {
    await writeFile(path, randomBytes(32), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === "EEXIST"))
      throw error;
  }
  await verifyPrivate(path, "file");
  const seed = await readFile(path);
  if (seed.length !== 32) throw new Error("Invalid private fixture seed.");
  return seed;
}

export async function saveCapture(result: ProbeResult, raw: boolean, root = ".probe") {
  await mkdir(root, { recursive: true, mode: 0o700 });
  await verifyPrivate(root, "directory");
  const directory = await mkdtemp(`${root}/${result.operation}-`);
  const write = (name: string, value: unknown) =>
    writeFile(`${directory}/${name}`, json(value), { mode: 0o600, flag: "wx" });
  const { body, ...metadata } = result;
  await write("metadata.json", { ...metadata, bodyKind: body.kind });
  if (body.kind === "json") {
    if (raw) await write("response.local.json", body.value);
    if (result.status >= 200 && result.status < 300) {
      await write("fixture.json", sanitize(result.operation, body.value, await fixtureSeed(root)));
    }
  }
  return directory;
}
