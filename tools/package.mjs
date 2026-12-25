// `npm run package`: packs dist/ into packages/gnocchi-<version>.tar.gz and writes its sha256
// beside it. The archive holds the files at its root, sorted, with fixed owner, mode and time, so
// the same dist gives the same bytes. No dependency: ustar headers and Node's gzip.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const packages = join(root, "packages");
const BLOCK = 512;

// A ustar header: name, mode, uid, gid, size, mtime, checksum, type, magic and version.
function header(name, size) {
  if (Buffer.byteLength(name) > 100) throw new Error(`${name}: longer than a tar name field`);
  const block = Buffer.alloc(BLOCK);
  const octal = (value, offset, width) =>
    block.write(`${value.toString(8).padStart(width - 1, "0")}\0`, offset);
  block.write(name, 0);
  octal(0o644, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(0, 136, 12);
  block.fill(" ", 148, 156);
  block.write("0", 156);
  block.write("ustar\u000000", 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const names = readdirSync(dist, { recursive: true, encoding: "utf8" })
  .filter((name) => statSync(join(dist, name)).isFile())
  .sort();
const parts = names.flatMap((name) => {
  const data = readFileSync(join(dist, name));
  return [header(name, data.length), data, Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK)];
});
// Two empty blocks end the archive.
const archive = gzipSync(Buffer.concat([...parts, Buffer.alloc(2 * BLOCK)]), { level: 9 });
const file = `gnocchi-${version}.tar.gz`;
const line = `${createHash("sha256").update(archive).digest("hex")}  ${file}\n`;
mkdirSync(packages, { recursive: true });
writeFileSync(join(packages, file), archive);
writeFileSync(join(packages, `${file}.sha256`), line);
process.stdout.write(line);
