const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFile, execFileSync } = require("node:child_process");
const { promisify } = require("node:util");
const execute = promisify(execFile);
const { download, extract, space } = require("./download.cjs");
const { reuse, remember, forget } = require("./shared-files.cjs");

// Engine builds come from this repository, including newer ones found later.
const repo = "jesdga95/basalt";
// The first entry is recommended and used for new installations.
const pinned = [
  {
    version: "0.12.0",
    bytes: 83197970,
    sha256: "80cb6ca543be672c2c8e9bbd63cfaf6680dfaf6cd9686bf8a2d43c2adaf626a8",
  },
  {
    version: "0.11.0",
    bytes: 106434979,
    sha256: "9858b53058cb57808cb44b49049cc90360767dee3efe430eceeefa06fdb1db65",
  },
  {
    version: "0.10.0",
    bytes: 98286673,
    sha256: "4b73a23ae413702caa71bf60c27fcbc089a5cdb1756b135b4dc9d1ab848a19b6",
  },
  {
    version: "0.9.0",
    bytes: 96839802,
    sha256: "7fef245fec8d8a5e75df2b5723fc55007305eed248485e1001aec667b23b5685",
  },
];
const version = pinned[0].version;
const versions = pinned.map((release) => release.version);
const folderFor = (v) => "basalt-v" + v + "-windows-x64";
const folder = folderFor(version);
// Every engine version uses the same cuBLAS and uv builds.
const shared = [
  {
    file: "cuBLAS.zip",
    url: "https://developer.download.nvidia.com/compute/cuda/redist/libcublas/windows-x86_64/libcublas-windows-x86_64-13.1.0.3-archive.zip",
    bytes: 403672823,
    sha256: "4ac4847bbe4f7709b244956fcfc32197a2954ee70b155cb67eebd9ee26f7e339",
    // Was davon am Ende im Engine-Ordner liegt. Diese Dateien teilen sich alle Versionen, siehe shared-files.cjs.
    files: [
      "bin/cublas64_13.dll",
      "bin/cublasLt64_13.dll",
      "cuBLAS-LICENSE.txt",
    ],
  },
  {
    file: "uv.zip",
    url: "https://files.pythonhosted.org/packages/bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl",
    bytes: 15904029,
    sha256: "bf2aa77b0798ddc74520593c4a89f37deca603761eec08a792587a934f42ecb3",
  },
];
const sharedSelectors = [
  (s) =>
    s.endsWith("/LICENSE")
      ? "cuBLAS-LICENSE.txt"
      : /\/bin\/x64\/cublas(Lt)?64_13\.dll$/.test(s)
        ? "bin/" + path.basename(s)
        : null,
  (s) =>
    s.endsWith("/scripts/uv.exe")
      ? "uv.exe"
      : s.includes("/licenses/")
        ? "uv-" + path.basename(s)
        : null,
];
// FFmpeg liest Videos. Basalt kommt ohne aus, deshalb laedt Elsewise es nur auf Wunsch (Knopf in der Pruefliste).
// Das ist die LGPL-Fassung von BtbN, auf die auch Basalts Anleitung verweist, aus dem Monats-Build November 2026. BtbN hebt
// Monats-Builds zwei Jahre auf. Danach hier einen neueren eintragen, die Pruefsumme steht auf der Release-Seite.
const ffmpeg = {
  file: "FFmpeg.zip",
  url: "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1.zip",
  sha256: "ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e",
};
// Diese fuenf braucht Basalt, swresample ueber avcodec. Der Rest des Archivs (ffmpeg.exe usw.) bleibt weg.
const ffmpegLibraries = ["avformat", "avcodec", "avutil", "swscale", "swresample"];
const ffmpegLibrary = /\/bin\/((avformat|avcodec|avutil|swscale|swresample)-\d+\.dll)$/;
const ffmpegFile = (s) => s.match(ffmpegLibrary)?.[1] ?? (/^[^/]+\/LICENSE(\.txt)?$/.test(s) ? "FFmpeg-LICENSE.txt" : null);
// Liegt neben den Engine-Ordnern statt darin: So gilt es fuer jede Version und ueberlebt eine Reparatur.
const ffmpegFolder = (root) => path.join(path.dirname(root), "ffmpeg");
async function installFfmpeg(root, signal, report, spec = ffmpeg) {
  const folder = ffmpegFolder(root),
    fresh = folder + ".new",
    cache = folder + ".download";
  const archive = await download(cache, spec, signal, report);
  report("Unpacking " + spec.file);
  await fs.promises.rm(fresh, { recursive: true, force: true });
  await fs.promises.mkdir(fresh, { recursive: true });
  await extract(archive, fresh, ffmpegFile, signal);
  const names = await fs.promises.readdir(fresh);
  const missing = ffmpegLibraries.filter((library) => !names.some((name) => name.startsWith(library + "-")));
  if (missing.length) throw new Error("The FFmpeg archive has no " + missing.join(", ") + ".");
  // Erst wenn alles da ist, ersetzt der neue Ordner den alten.
  await fs.promises.rm(folder, { recursive: true, force: true });
  await fs.promises.rename(fresh, folder);
  await fs.promises.rm(cache, { recursive: true, force: true }).catch(() => {});
}
const bin = (root) =>
  path.join(
    root,
    "bin",
    process.platform === "win32" ? "basalt.exe" : "basalt",
  );
const installed = (root) =>
  [
    "bin/basalt.exe",
    "bin/cublas64_13.dll",
    "bin/cublasLt64_13.dll",
    "serve/config.py",
    ".venv/Scripts/python.exe",
    "installed.txt",
  ].every((file) => fs.existsSync(path.join(root, file)));

const childOptions = (root) => ({
  cwd: root,
  windowsHide: true,
  env: {
    ...process.env,
    PYTHONUTF8: "1",
    PYTHONUNBUFFERED: "1",
    PYTHONNOUSERSITE: "1",
    PYTHONPATH: "",
    PYTHONHOME: "",
    VIRTUAL_ENV: "",
    // Basalt sucht FFmpeg neben basalt.exe und dann der Reihe nach im PATH.
    PATH: [path.join(root, "bin"), ffmpegFolder(root), process.env.PATH].join(path.delimiter),
  },
});
function terminate(child) {
  if (!child?.pid || child.exitCode != null || child.signalCode != null) return;
  if (process.platform === "win32") {
    try {
      execFileSync(
        path.join(process.env.SystemRoot, "System32", "taskkill.exe"),
        ["/pid", String(child.pid), "/t", "/f"],
        { windowsHide: true, timeout: 6000, stdio: "ignore" },
      );
      return;
    } catch {}
  }
  child.kill();
}

// Newer releases found on GitHub. See engine-updates.cjs.
let found = [];
function setFound(releases) {
  found = releases;
}
function releaseFor(selected) {
  const release = [...pinned, ...found].find((r) => r.version === selected);
  if (!release) throw Error("Unknown Basalt version.");
  const name = folderFor(selected);
  return {
    folder: name,
    dependencies: [
      {
        file: "Basalt.zip",
        url:
          "https://github.com/" +
          repo +
          "/releases/download/v" +
          selected +
          "/" +
          name +
          ".zip",
        bytes: release.bytes,
        sha256: release.sha256,
      },
      ...shared,
    ],
    selectors: [
      (s) => (s.startsWith(name + "/") ? s.slice(name.length + 1) : null),
      ...sharedSelectors,
    ],
  };
}
const { dependencies, selectors } = releaseFor(version);
async function install(root, signal, report, selected = version) {
  const { dependencies, selectors } = releaseFor(selected);
  await fs.promises.mkdir(root, { recursive: true });
  const cache = path.join(root, "downloads");
  if ((await space(root)) < 2 * 2 ** 30)
    throw new Error("Free at least 2 GiB on the Windows drive for setup.");
  // War die Engine schon fertig, ist das eine Reparatur. Dann bewusst alles frisch laden statt etwas zu teilen,
  // denn die kaputte Datei koennte genau die geteilte sein.
  const repair = installed(root);
  await fs.promises.rm(path.join(root, "installed.txt"), { force: true });
  for (let i = 0; i < dependencies.length; i++) {
    const spec = dependencies[i];
    if (spec.files && !repair) {
      const from = await reuse(root, spec, installed);
      if (from) {
        report("Reusing " + spec.file + " from " + path.basename(from));
        continue;
      }
    }
    const archive = await download(cache, spec, signal, report);
    report("Unpacking " + spec.file);
    if (spec.files) await forget(root, spec);
    await extract(archive, root, selectors[i], signal);
    if (spec.files) await remember(root, spec);
  }
  signal.throwIfAborted();
  report("Setting up private Python and server packages");
  const options = childOptions(root);
  Object.assign(options.env, {
    UV_PYTHON_INSTALL_DIR: path.join(root, "python"),
    UV_CACHE_DIR: path.join(root, "cache"),
    UV_PROJECT_ENVIRONMENT: path.join(root, ".venv"),
    UV_PYTHON_DOWNLOADS: "automatic",
    UV_SYSTEM_CERTS: "1", // wie certificates.cjs, uv laedt selbst aus dem Netz
  });
  const sync = execute(
    path.join(root, "uv.exe"),
    [
      "sync",
      "--frozen",
      "--managed-python",
      "--python",
      "3.13",
      "--no-config",
      "--no-progress",
      "--link-mode",
      "copy",
    ],
    { ...options, timeout: 20 * 60 * 1000 },
  );
  const stop = () => terminate(sync.child);
  signal.addEventListener("abort", stop, { once: true });
  try {
    await sync;
  } finally {
    signal.removeEventListener("abort", stop);
  }
  signal.throwIfAborted();
  report("Finishing setup");
  await fs.promises.writeFile(path.join(root, "installed.txt"), selected);
  if (!installed(root))
    throw new Error(
      "Runtime files are missing. Check your security software and run setup again.",
    );
  for (const name of ["cache", "downloads"])
    await fs.promises
      .rm(path.join(root, name), { recursive: true, force: true })
      .catch(() => {});
}

async function doctor(root, models, args = []) {
  let stdout;
  try {
    ({ stdout } = await execute(
      bin(root),
      ["doctor", "--json", "--models-dir", models, ...args],
      { ...childOptions(root), timeout: 90000 },
    ));
  } catch (e) {
    if (!e.stdout)
      throw new Error(
        e.stderr || "Could not start Basalt. Run setup again. " + e.message,
      );
    stdout = e.stdout;
  }
  const report = JSON.parse(stdout);
  if (report.schema !== 1) throw new Error("Unknown Basalt doctor response.");
  return report;
}

async function hardware() {
  let gpus = [];
  const program =
    process.platform === "win32"
      ? path.join(process.env.SystemRoot, "System32", "nvidia-smi.exe")
      : "nvidia-smi";
  try {
    const { stdout } = await execute(
      program,
      [
        "--query-gpu=index,name,compute_cap,driver_version,memory.total,memory.used,utilization.gpu,temperature.gpu",
        "--format=csv,noheader,nounits",
      ],
      { windowsHide: true, timeout: 6000 },
    );
    gpus = stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [index, name, arch, driver, vram, used, load, temp] =
          line.split(/,\s*/);
        return {
          index: +index,
          name,
          arch,
          driver,
          vram: +vram,
          used: +used,
          load: +load,
          temp: +temp,
          supported: Number(arch) === 12 && parseInt(driver) >= 580,
        };
      });
  } catch {}
  return { gpus, total: os.totalmem(), free: os.freemem(), time: Date.now() };
}
module.exports = {
  repo,
  versions,
  folderFor,
  setFound,
  releaseFor,
  version,
  folder,
  dependencies,
  selectors,
  bin,
  installed,
  childOptions,
  terminate,
  install,
  installFfmpeg,
  doctor,
  hardware,
};
