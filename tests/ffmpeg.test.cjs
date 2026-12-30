// Der FFmpeg-Download, gegen einen kleinen Server auf diesem PC und mit einem nachgemachten Archiv.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { createHash } = require("node:crypto");
const { crc32 } = require("node:zlib");
const { installFfmpeg, childOptions } = require("../desktop/runtime.cjs");

// Ein ZIP ohne Kompression: je Datei ein Kopf mit Inhalt, am Ende das Verzeichnis.
function zip(files) {
  const parts = [],
    index = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text),
      title = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(title.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from("PK\x03\x04", "latin1"), common, title, data);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, tail, title);
    at += 30 + title.length + data.length;
  }
  const list = Buffer.concat(index),
    end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
const top = "ffmpeg-n8.1-win64-lgpl-shared/";
const complete = {
  [top + "LICENSE.txt"]: "LGPL",
  [top + "bin/ffmpeg.exe"]: "not needed",
  [top + "bin/avdevice-62.dll"]: "not needed",
  [top + "bin/avformat-62.dll"]: "avformat",
  [top + "bin/avcodec-62.dll"]: "avcodec",
  [top + "bin/avutil-60.dll"]: "avutil",
  [top + "bin/swscale-9.dll"]: "swscale",
  [top + "bin/swresample-6.dll"]: "swresample",
  [top + "lib/avformat.lib"]: "not needed",
};

test("FFmpeg lands once beside the engines, and only when the archive is right", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "elsewise-ffmpeg-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  let body = zip(complete);
  const server = http.createServer((request, response) => {
    response.writeHead(200, { "content-length": body.length });
    response.end(request.method === "HEAD" ? undefined : body);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const root = path.join(home, "basalt-v0.12.0-windows-x64"),
    folder = path.join(home, "ffmpeg");
  const spec = () => ({
    file: "FFmpeg.zip",
    url: "http://127.0.0.1:" + server.address().port + "/FFmpeg.zip",
    sha256: createHash("sha256").update(body).digest("hex"),
  });
  const get = (what) => installFfmpeg(root, new AbortController().signal, () => {}, what);

  await get(spec());
  const files = ["FFmpeg-LICENSE.txt", "avcodec-62.dll", "avformat-62.dll", "avutil-60.dll", "swresample-6.dll", "swscale-9.dll"];
  assert.deepEqual(fs.readdirSync(folder).sort(), files);
  assert.equal(fs.readFileSync(path.join(folder, "avcodec-62.dll"), "utf8"), "avcodec");
  assert.deepEqual(fs.readdirSync(home), ["ffmpeg"]); // Archiv und Zwischenordner sind weg
  // Jede Engine-Version daneben findet es ueber den PATH, gleich nach ihrem eigenen Ordner.
  for (const version of ["0.12.0", "0.13.0"]) {
    const other = path.join(home, "basalt-v" + version + "-windows-x64");
    assert.deepEqual(childOptions(other).env.PATH.split(path.delimiter).slice(0, 2), [path.join(other, "bin"), folder]);
  }
  // Falsche Pruefsumme oder unvollstaendiges Archiv: Was schon da ist, bleibt.
  await assert.rejects(get({ ...spec(), sha256: "0".repeat(64) }), /Checksum mismatch/);
  const { [top + "bin/swscale-9.dll"]: gone, ...rest } = complete;
  body = zip(rest);
  await assert.rejects(get(spec()), /no swscale/);
  assert.deepEqual(fs.readdirSync(folder).sort(), files);
});
