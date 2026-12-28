import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createPackage } from "@electron/asar";
import { NtExecutable, NtExecutableResource, Resource, Data } from "resedit";
import sharp from "sharp";
import seven from "7zip-bin";

// Name und Version stehen nur noch in package.json. Zum Erhoehen der Version genuegt eine Zeile dort.
const { version, productName } = JSON.parse(
  fs.readFileSync("package.json", "utf8"),
);
const cache = ".cache",
  target = cache + "/windows";
// unpack() loescht den Zielordner gleich. Liegen dort Modelle (aus aelteren Builds), lieber abbrechen.
const models = target + "/Basalt Models";
if (
  fs.existsSync(models) &&
  fs
    .readdirSync(models, { recursive: true })
    .some((name) => /\.basalt(\.part)?$/i.test(name))
)
  throw Error("Move your models out of " + path.resolve(models) + " first.");
for (const dir of [cache, "release"]) fs.mkdirSync(dir, { recursive: true });
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
if (process.platform !== "win32") fs.chmodSync(seven.path7za, 0o755);
function unpack(file, dir, url, digest) {
  file = cache + "/" + file;
  if (!fs.existsSync(file))
    run("curl", ["--fail", "-L", "--retry", "3", url, "-o", file]);
  if (hash(file) !== digest) throw Error("Incorrect checksum: " + file);
  fs.rmSync(dir, { recursive: true, force: true });
  run(seven.path7za, ["x", "-y", file, "-o" + dir]);
}
unpack(
  "electron.zip",
  target,
  "https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip",
  "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3",
);
unpack(
  "nsis.7z",
  cache + "/nsis",
  "https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z",
  "9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa",
);

// Encode the vector app mark at each shell icon size.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header[2] = 1;
header[4] = sizes.length;
let offset = header.length;
const icons = [header];
for (const [i, size] of sizes.entries()) {
  // Windows nimmt je nach Stelle eine andere Groesse aus der .ico-Datei. Die kleinen bekommen das kraeftigere Logo.
  const drawing = size <= 32 ? "build/mark-small.svg" : "build/mark.svg";
  const png = await sharp(drawing, { density: 384 })
    .resize(size)
    .png()
    .toBuffer();
  const at = 6 + 16 * i;
  header[at] = header[at + 1] = size % 256;
  header[at + 4] = 1;
  header[at + 6] = 32;
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  icons.push(png);
  offset += png.length;
}
const ico = Buffer.concat(icons);
fs.writeFileSync(cache + "/mark.ico", ico);
const exe = NtExecutable.from(fs.readFileSync(target + "/electron.exe"), {
  ignoreCert: true,
});
const res = NtExecutableResource.from(exe);
const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  group.id,
  group.lang,
  Data.IconFile.from(ico).icons.map((item) => item.data),
);
const v = Resource.VersionInfo.fromEntries(res.entries)[0];
const numbers = version.split(".").map(Number);
v.setFileVersion(...numbers, 0, 1033);
v.setProductVersion(...numbers, 0, 1033);
v.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    FileDescription: productName,
    ProductName: productName,
    OriginalFilename: productName + ".exe",
    InternalName: productName,
    CompanyName: "Gehirnreaktor",
    LegalCopyright: "ProteusFR and the Basalt Studio contributors",
  },
);
v.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(target + "/" + productName + ".exe", Buffer.from(exe.generate()));
fs.unlinkSync(target + "/electron.exe");
fs.unlinkSync(target + "/resources/default_app.asar");
await createPackage("dist", target + "/resources/app.asar");
// Das Terminal der Seite "Agent". Warum neben app.asar und nicht darin, steht in desktop/terminal.cjs.
// Das Paket bringt fertigen Code fuer mehrere Systeme und viel zum Selberbauen mit. Wir brauchen nur diese Teile.
const pty = "node_modules/node-pty/";
const native = "prebuilds/win32-x64/";
for (const part of [
  "package.json",
  "LICENSE",
  "lib",
  native + "conpty.node",
  native + "conpty_console_list.node",
  native + "conpty",
]) {
  if (!fs.existsSync(pty + part))
    throw Error("Missing " + pty + part + ". Run npm install.");
  fs.cpSync(pty + part, target + "/resources/node-pty/" + part, {
    recursive: true,
  });
}
fs.cpSync("licenses", target + "/licenses", { recursive: true });
// The top-level LICENSE in the Electron distribution belongs to Electron.
fs.copyFileSync("LICENSE", target + "/licenses/Elsewise.txt");
const docs = "https://github.com/Gehirnreaktor/Elsewise";
const guide = fs
  .readFileSync("README.md", "utf8")
  .replace(/\]\(#/g, "](" + docs + "#")
  .replace(
    /\]\((?=(?:docs|licenses)\/|(?:LICENSE|[A-Z_]+\.md)\))/g,
    "](" + docs + "/blob/main/",
  );
fs.writeFileSync(target + "/README.txt", guide);
const uninstall = fs
  .readdirSync(target, { recursive: true })
  .sort()
  .reverse()
  .map(
    (file) =>
      (fs.statSync(path.join(target, file)).isDirectory()
        ? "RMDir"
        : "Delete") +
      ' "$INSTDIR\\' +
      file.replaceAll("/", "\\") +
      '"',
  );
fs.writeFileSync(cache + "/uninstall.nsh", uninstall.join("\n") + "\n");

// "npm run app" haengt --app an: Dann ist hier Schluss, der Installer entfaellt.
if (process.argv.includes("--app")) {
  console.log("Fertig: " + path.resolve(target, productName + ".exe"));
  process.exit();
}

const nsis = path.resolve(cache, "nsis");
const compiler = path.join(
  nsis,
  { linux: "linux/makensis", win32: "makensis.exe", darwin: "mac/makensis" }[
    process.platform
  ],
);
if (process.platform !== "win32") fs.chmodSync(compiler, 0o755);
const script = process.platform === "win32" ? "setup.nsi" : "build/setup.nsi";
run(compiler, ["-DVERSION=" + version, script], {
  ...(process.platform === "win32" && { cwd: "build" }),
  env: { ...process.env, NSISDIR: nsis },
});
const name = productName + "-" + version + "-Setup.exe";
fs.writeFileSync(
  "release/SHA256SUMS.txt",
  hash("release/" + name) + "  " + name + "\n",
);
