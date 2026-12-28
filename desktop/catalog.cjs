const { askJson } = require("./ask.cjs");
const packs = require("./packs.json");
const namePattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
function parseRepo(text) {
  let value = String(text).trim();
  if (value.startsWith("https://")) {
    const u = new URL(value);
    if (u.origin !== "https://huggingface.co" || u.username || u.password)
      throw Error("Use a public huggingface.co model link.");
    value = u.pathname.slice(1);
  }
  const [owner, name, mode, rev, ...rest] = value.replace(/\/$/, "").split("/");
  if (
    !owner ||
    !name ||
    ![owner, name].every((v) => namePattern.test(v)) ||
    (mode &&
      (!["tree", "blob", "resolve"].includes(mode) ||
        !rev ||
        !namePattern.test(rev)))
  )
    throw Error("Enter a Hugging Face model link or owner/repository.");
  return {
    repo: owner + "/" + name,
    rev,
    selected:
      mode && mode !== "tree" ? decodeURIComponent(rest.join("/")) : null,
  };
}
function selectPacks({ repo, selected }, data) {
  if (!/^[a-f0-9]{40}$/.test(data.sha))
    throw Error("No pinned revision found.");
  const result = [];
  for (const item of data.siblings || []) {
    const file = item.rfilename;
    if (
      typeof file !== "string" ||
      (selected && selected !== file) ||
      !namePattern.test(file) ||
      file.length > 200 ||
      !file.endsWith(".basalt") ||
      /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(file)
    )
      continue;
    if (
      !Number.isSafeInteger(item.size) ||
      item.size < 65536 ||
      !/^[a-f0-9]{64}$/.test(item.lfs?.sha256)
    )
      continue;
    result.push({
      file,
      repo,
      revision: data.sha,
      bytes: item.size,
      sha256: item.lfs.sha256,
      license: String(data.cardData?.license || "other"),
    });
  }
  if (!result.length)
    throw Error(
      "No .basalt files with a checksum found at the repository root.",
    );
  return result.sort((a, b) => a.bytes - b.bytes);
}
async function lookup(text) {
  const target = parseRepo(text);
  const response = await fetch(
    "https://huggingface.co/api/models/" +
      target.repo +
      (target.rev ? "/revision/" + target.rev : "") +
      "?blobs=true",
    { signal: AbortSignal.timeout(20000) },
  );
  if (!response.ok)
    throw Error(
      "Cannot open this Hugging Face repository. Check that it is public and the link is correct.",
    );
  return selectPacks(target, await response.json());
}
// Neue Modelle: alles von diesem Anbieter, was noch nicht im mitgelieferten Katalog (packs.json) steht.
const publisher = "jesdga";
function newModels(data) {
  if (!Array.isArray(data)) throw Error("Unexpected Hugging Face response.");
  const known = new Set(packs.map((pack) => pack.repo.toLowerCase()));
  return data
    .map((model) => ({ repo: String(model?.id), created: model?.createdAt }))
    .filter(({ repo, created }) => {
      const [owner, name, ...rest] = repo.split("/");
      return (
        owner === publisher &&
        !rest.length &&
        namePattern.test(name) &&
        /-basalt$/i.test(name) &&
        !Number.isNaN(Date.parse(created)) &&
        !known.has(repo.toLowerCase())
      );
    })
    .map(({ repo, created }) => ({ repo, created, name: repo.split("/")[1].replace(/-basalt$/i, "") }))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
}
async function findModels() {
  return newModels(await askJson("https://huggingface.co/api/models?author=" + publisher + "&limit=100"));
}
function urlFor(spec) {
  return (
    "https://huggingface.co/" +
    spec.repo +
    "/resolve/" +
    spec.revision +
    "/" +
    encodeURIComponent(spec.file)
  );
}
async function validateRemote(spec, signal) {
  const res = await fetch(urlFor(spec), {
    headers: { Range: "bytes=0-63", "Accept-Encoding": "identity" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (
    res.status !== 206 ||
    res.headers.get("content-range") !== "bytes 0-63/" + spec.bytes ||
    (res.headers.has("content-length") &&
      Number(res.headers.get("content-length")) !== 64)
  ) {
    await res.body?.cancel();
    throw Error(
      "Cannot verify the remote pack header. Use a public single-file Basalt model.",
    );
  }
  const head = Buffer.from(await res.arrayBuffer());
  if (
    head.length !== 64 ||
    head.toString("ascii", 0, 8) !== "BASALTMF" ||
    ![2, 3].includes(head.readUInt32LE(8)) ||
    Number(head.readBigUInt64LE(16)) !== spec.bytes ||
    head[24] ||
    head[25]
  )
    throw Error(
      "Only single-file Basalt v2 or v3 packs can be downloaded. Import split packs from disk.",
    );
}
module.exports = {
  packs,
  parseRepo,
  selectPacks,
  lookup,
  newModels,
  findModels,
  validateRemote,
  urlFor,
};
