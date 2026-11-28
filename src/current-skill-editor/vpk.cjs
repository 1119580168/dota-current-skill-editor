const fs = require("node:fs/promises");
const { TextDecoder } = require("node:util");
const { noLinks } = require("../backend/files.cjs");

const MAX_TREE = 64 * 1024 ** 2;

async function readAt(handle, position, length, message) {
  const stat = await handle.stat();
  if (
    !stat.isFile() ||
    !Number.isSafeInteger(position) ||
    !Number.isSafeInteger(length) ||
    position < 0 ||
    length < 0 ||
    position + length > stat.size
  )
    throw Error(message);
  const bytes = Buffer.alloc(length);
  let count = 0;
  while (count < length) {
    const next = await handle.read(
      bytes,
      count,
      length - count,
      position + count,
    );
    if (!next.bytesRead) throw Error(message);
    count += next.bytesRead;
  }
  return bytes;
}

function safeTreePart(value, directory = false) {
  if (value === " ") return;
  if (
    !value ||
    /[\\:\x00-\x1f\x7f]/.test(value) ||
    value.startsWith("/") ||
    (!directory && value.includes("/")) ||
    value.split("/").some((part) => !part || part === "." || part === "..")
  )
    throw Error("VPK 目录含不安全的资源路径");
}

function parseTree(tree, wanted, fileLimit) {
  let position = 0;
  const entries = new Map();
  const string = () => {
    const end = tree.indexOf(0, position);
    if (end < position || end - position > 4096)
      throw Error("VPK 目录字符串损坏");
    const value = new TextDecoder("utf-8", { fatal: true }).decode(
      tree.subarray(position, end),
    );
    position = end + 1;
    return value;
  };
  for (let extension; (extension = string());) {
    safeTreePart(extension);
    for (let directory; (directory = string());) {
      safeTreePart(directory, true);
      for (let name; (name = string());) {
        safeTreePart(name);
        if (
          position + 18 > tree.length ||
          tree.readUInt16LE(position + 16) !== 65535
        )
          throw Error("VPK 目录条目损坏");
        const preloadSize = tree.readUInt16LE(position + 4);
        const entry = {
          archive: tree.readUInt16LE(position + 6),
          offset: tree.readUInt32LE(position + 8),
          length: tree.readUInt32LE(position + 12),
        };
        position += 18;
        if (position + preloadSize > tree.length)
          throw Error("VPK 预载数据截断");
        const relative =
          (directory === " " ? "" : directory + "/") +
          name +
          (extension === " " ? "" : "." + extension);
        if (wanted.has(relative)) {
          if (entries.has(relative)) throw Error("VPK 指定资源重复");
          if (entry.length + preloadSize > fileLimit || entry.archive > 0x7fff)
            throw Error("VPK 指定资源大小或分块无效");
          entry.preload = tree.subarray(position, position + preloadSize);
          entries.set(relative, entry);
        }
        position += preloadSize;
      }
    }
  }
  if (position !== tree.length) throw Error("VPK 目录存在多余或截断数据");
  return entries;
}

async function readArchive(directory, wanted, { fileLimit, totalLimit, resolvePart, missing = "VPK 缺少所需资源：" }) {
  await noLinks(directory);
  const handle = await fs.open(directory, "r");
  try {
    const first = await readAt(handle, 0, 12, "VPK 文件头截断");
    const version = first.readUInt32LE(4),
      size = first.readUInt32LE(8);
    if (
      first.readUInt32LE(0) !== 0x55aa1234 ||
      ![1, 2].includes(version) ||
      size < 1 ||
      size > MAX_TREE
    )
      throw Error("VPK 文件头、版本或目录大小无效");
    const start = version === 1 ? 12 : 28;
    const extra =
      version === 2 ? await readAt(handle, 12, 16, "VPK 文件头截断") : null;
    const tree = await readAt(handle, start, size, "VPK 目录截断");
    const entries = parseTree(tree, wanted, fileLimit);
    const result = new Map();
    let total = 0;
    for (const name of wanted) {
      const entry = entries.get(name);
      if (!entry) throw Error(missing + name);
      total += entry.length + entry.preload.length;
      if (total > totalLimit) throw Error("VPK 指定资源总大小过大");
      let payload = Buffer.alloc(0);
      if (entry.length) {
        if (entry.archive === 0x7fff) {
          if (extra && entry.offset + entry.length > extra.readUInt32LE(0))
            throw Error("VPK 内嵌资源超出数据区");
          payload = await readAt(
            handle,
            start + size + entry.offset,
            entry.length,
            "VPK 内嵌资源截断",
          );
        } else {
          if (!resolvePart) throw Error("VPK 指定资源需要分块文件");
          const part = resolvePart(entry.archive);
          await noLinks(part);
          const archive = await fs.open(part, "r");
          try {
            payload = await readAt(
              archive,
              entry.offset,
              entry.length,
              "VPK 分块资源截断",
            );
          } finally {
            await archive.close();
          }
        }
      }
      result.set(name, Buffer.concat([entry.preload, payload]));
    }
    return result;
  } finally {
    await handle.close();
  }
}

module.exports = { readAt, readArchive };
