import { execFileSync } from "node:child_process";
import path from "node:path";
import { chmodSync, existsSync, readFileSync, unlinkSync } from "node:fs";
import seven from "7zip-bin";

if (process.platform !== "win32") chmodSync(seven.path7za, 0o755);
const { version, productName } = JSON.parse(readFileSync("package.json", "utf8"));
const dest = path.resolve(
  "release",
  productName + "-" + version + "-Windows-x64.zip",
);
if (existsSync(dest)) unlinkSync(dest);
execFileSync(seven.path7za, ["a", "-tzip", "-mx=5", dest, "."], {
  cwd: ".cache/windows",
  stdio: "inherit",
});
execFileSync(seven.path7za, ["t", dest], { stdio: "inherit" });
