import { build } from "esbuild";
import { mkdir, rm, copyFile, cp, writeFile, readFile } from "node:fs/promises";
await rm("dist", { recursive: true, force: true });
await mkdir("dist");
await Promise.all([
  build({
    entryPoints: ["ui/app.jsx"],
    bundle: true,
    jsx: "automatic",
    minify: true,
    target: "chrome135",
    loader: { ".woff2": "file", ".svg": "file" },
    outdir: "dist",
  }),
  build({
    entryPoints: ["desktop/main.cjs"],
    bundle: true,
    platform: "node",
    external: ["electron", "node-pty"], // node-pty: siehe desktop/terminal.cjs
    target: "node24",
    outfile: "dist/main.cjs",
  }),
  copyFile("desktop/preload.cjs", "dist/preload.cjs"),
  // Beide laufen in Pi, nicht in Elsewise. Deshalb eigene Dateien statt ein Teil von main.cjs.
  copyFile("desktop/agents/pi-extension.mjs", "dist/pi-extension.mjs"),
  copyFile("desktop/agents/pi-guard.mjs", "dist/pi-guard.mjs"),
  cp("ui/editor", "dist/editor", { recursive: true }),
  writeFile(
    "dist/index.html",
    (await readFile("ui/index.html", "utf8")).replace(
      "<body>",
      "<body>" + (await readFile("ui/strata/sprite.svg", "utf8")),
    ),
  ),
]);
const { name, version, productName } = JSON.parse(
  await readFile("package.json"),
);
await writeFile(
  "dist/package.json",
  JSON.stringify({ name, version, productName, main: "main.cjs" }),
);
const { default: sharp } = await import("sharp");
await sharp("build/mark-small.svg", { density: 192 })
  .resize(32, 32)
  .png()
  .toFile("dist/tray.png");
