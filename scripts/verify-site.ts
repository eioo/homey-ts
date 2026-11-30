import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const site = resolve(Bun.argv[2] ?? "out/site");
const base = new URL("https://example.invalid/homey-ts/");
const landing = join(site, "index.html");
const links = new Set<string>();
const anchors = new Set<string>();
const examples: string[] = [];
const setup: string[] = [];
function collectCode(blocks: string[]) {
  return {
    element() {
      blocks.push("");
    },
    text(chunk: { text: string }) {
      const last = blocks.length - 1;
      blocks[last] = (blocks[last] ?? "") + chunk.text;
    },
  };
}
new HTMLRewriter()
  .on("[href], [src]", {
    element(element) {
      for (const attribute of ["href", "src"]) {
        const link = element.getAttribute(attribute);
        if (link !== null) links.add(link);
      }
    },
  })
  .on("[id]", {
    element(element) {
      const id = element.getAttribute("id");
      if (id !== null) anchors.add(id);
    },
  })
  .on(".example-panel pre code", collectCode(examples))
  .on(".setup-code pre code", collectCode(setup))
  .transform(await Bun.file(landing).text());

for (const link of links) {
  const url = new URL(link, base);
  if (url.origin !== base.origin) continue;
  const path = decodeURIComponent(url.pathname);
  if (!path.startsWith(base.pathname)) throw new Error(`Link leaves project site: ${link}`);
  const relative = path.slice(base.pathname.length);
  const target = resolve(site, path.endsWith("/") ? `${relative}index.html` : relative);
  if (!target.startsWith(`${site}/`) || !(await Bun.file(target).exists())) {
    throw new Error(`Missing site link target: ${link}`);
  }
  const anchor = decodeURIComponent(url.hash.slice(1));
  if (!anchor) continue;
  let found = target === landing && anchors.has(anchor);
  if (target !== landing) {
    new HTMLRewriter()
      .on("[id]", {
        element(element) {
          if (element.getAttribute("id") === anchor) found = true;
        },
      })
      .transform(await Bun.file(target).text());
  }
  if (!found) throw new Error(`Missing site link anchor: ${link}`);
}

if (
  setup.length !== 1 ||
  !setup[0]?.trim() ||
  !examples.length ||
  examples.some((code) => !code.trim())
) {
  throw new Error("Expected one setup snippet and non-empty landing-page examples.");
}
// HTMLRewriter returns raw text, including entity spellings within highlighted code.
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (code: string) =>
  code.replace(/&(amp|lt|gt|quot|apos);/g, (entity, name: string) => entities[name] ?? entity);
const temp = mkdtempSync(join(tmpdir(), "homey-ts-site-"));
try {
  const files = await Promise.all(
    examples.map(async (code, index) => {
      const file = `example-${index + 1}.mts`;
      await Bun.write(join(temp, file), decode(`${setup[0]}\n\n${code}`));
      return file;
    }),
  );
  await Bun.write(
    join(temp, "tsconfig.json"),
    JSON.stringify({
      extends: resolve("tsconfig.base.json"),
      compilerOptions: {
        noEmit: true,
        noUnusedLocals: false,
        types: ["bun"],
        typeRoots: [resolve("node_modules/@types")],
        paths: { "homey-ts": [resolve("src/index.ts")] },
      },
      files,
    }),
  );
  const result = Bun.spawnSync([resolve("node_modules/.bin/tsc"), "-p", temp], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if (result.exitCode !== 0) throw new Error("Landing-page examples did not type-check.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log(`Verified ${examples.length} landing-page examples and local links.`);
