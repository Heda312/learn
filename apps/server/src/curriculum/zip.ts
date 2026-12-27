import zlib from "node:zlib";

export interface ZipFileEntry {
  path: string;
  content: Buffer;
}

export interface ParseZipOptions {
  maxEntries?: number;
  maxTotalBytes?: number;
}

const DEFAULT_MAX_ENTRIES = 250;
const DEFAULT_MAX_TOTAL_BYTES = 12 * 1024 * 1024; // 12 MB uncompressed safety cap

const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i] ?? 0;
    const lookup = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = lookup ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function normalizeSafeZipEntryPath(rawPath: string): string | null {
  if (rawPath.includes("\0")) {
    throw new Error(`Unsafe ZIP entry path containing null byte`);
  }
  const posix = rawPath.replace(/\\/g, "/");
  if (posix.startsWith("/") || /^[a-zA-Z]:/.test(posix)) {
    throw new Error(`Unsafe absolute ZIP entry path: "${rawPath}"`);
  }

  const parts = posix.split("/").filter((part) => part.length > 0 && part !== ".");
  if (parts.length === 0) {
    return null;
  }
  for (const part of parts) {
    if (part === "..") {
      throw new Error(`Path traversal detected in ZIP entry: "${rawPath}"`);
    }
  }

  const normalized = parts.join("/");
  // Ignore macOS archive artifacts
  if (
    normalized === "__MACOSX" ||
    normalized.startsWith("__MACOSX/") ||
    parts[parts.length - 1] === ".DS_Store"
  ) {
    return null;
  }
  return normalized;
}

function findEocdOffset(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIG) {
      const commentLen = buffer.readUInt16LE(offset + 20);
      if (offset + 22 + commentLen === buffer.length) {
        return offset;
      }
    }
  }
  return -1;
}

export function parseZipBuffer(
  buffer: Buffer,
  options: ParseZipOptions = {},
): ZipFileEntry[] {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;

  if (buffer.length < 22) {
    throw new Error("Invalid ZIP archive: file is too small");
  }

  const eocdOffset = findEocdOffset(buffer);
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP archive: missing End of Central Directory");
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (entryCount === 0xffff || centralDirOffset === 0xffffffff) {
    throw new Error("ZIP64 archives are not supported");
  }

  if (centralDirOffset + centralDirSize > eocdOffset) {
    throw new Error("Invalid ZIP archive: central directory out of bounds");
  }

  const entries: ZipFileEntry[] = [];
  const seenPaths = new Set<string>();
  let totalBytes = 0;
  let cursor = centralDirOffset;

  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > buffer.length) {
      throw new Error("Invalid ZIP archive: truncated central directory entry");
    }
    if (buffer.readUInt32LE(cursor) !== CENTRAL_DIR_HEADER_SIG) {
      throw new Error("Invalid ZIP archive: malformed central directory signature");
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const externalAttr = buffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + fileNameLength;
    if (nameEnd + extraLength + commentLength > buffer.length) {
      throw new Error("Invalid ZIP archive: central directory filename out of bounds");
    }

    const rawName = buffer.subarray(nameStart, nameEnd).toString("utf8");
    cursor = nameEnd + extraLength + commentLength;

    // Skip directory entries
    if (rawName.endsWith("/") || rawName.endsWith("\\")) {
      continue;
    }

    // Reject POSIX symlinks (S_IFLNK = 0120000)
    const unixMode = (externalAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new Error(`Symbolic links are not allowed in module ZIP: "${rawName}"`);
    }

    const safePath = normalizeSafeZipEntryPath(rawName);
    if (!safePath) {
      continue;
    }

    if (entries.length >= maxEntries) {
      throw new Error(`ZIP archive exceeds maximum allowed file count (${maxEntries})`);
    }
    if (seenPaths.has(safePath)) {
      throw new Error(`Duplicate entry path in ZIP archive: "${safePath}"`);
    }
    if (uncompressedSize > maxTotalBytes || totalBytes + uncompressedSize > maxTotalBytes) {
      throw new Error(
        `ZIP archive exceeds maximum uncompressed size (${Math.round(maxTotalBytes / (1024 * 1024))} MB)`,
      );
    }

    if (localHeaderOffset + 30 > buffer.length) {
      throw new Error("Invalid ZIP archive: local file header out of bounds");
    }
    if (buffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIG) {
      throw new Error("Invalid ZIP archive: malformed local file header signature");
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buffer.length) {
      throw new Error(`Invalid ZIP archive: truncated file data for "${safePath}"`);
    }

    const compressedSlice = buffer.subarray(dataStart, dataEnd);
    let content: Buffer;

    if (compressionMethod === 0) {
      content = Buffer.from(compressedSlice);
    } else if (compressionMethod === 8) {
      content = zlib.inflateRawSync(compressedSlice, {
        maxOutputLength: maxTotalBytes - totalBytes,
      });
    } else {
      throw new Error(
        `Unsupported ZIP compression method (${compressionMethod}) for "${safePath}"`,
      );
    }

    if (content.length !== uncompressedSize) {
      throw new Error(`ZIP size mismatch for "${safePath}"`);
    }
    if (crc32(content) !== expectedCrc) {
      throw new Error(`ZIP CRC32 checksum mismatch for "${safePath}"`);
    }

    totalBytes += content.length;
    seenPaths.add(safePath);
    entries.push({ path: safePath, content });
  }

  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

export function stripSingleRootFolder(
  entries: ReadonlyArray<ZipFileEntry>,
): ZipFileEntry[] {
  if (entries.length === 0) {
    return [];
  }
  const hasRootModuleYaml = entries.some((e) => e.path === "module.yaml");
  if (hasRootModuleYaml) {
    return [...entries];
  }

  const firstSegments = new Set<string>();
  for (const entry of entries) {
    const slashIdx = entry.path.indexOf("/");
    if (slashIdx <= 0) {
      return [...entries];
    }
    firstSegments.add(entry.path.slice(0, slashIdx));
  }

  if (firstSegments.size !== 1) {
    return [...entries];
  }

  const prefix = `${Array.from(firstSegments)[0]}/`;
  return entries.map((entry) => ({
    path: entry.path.slice(prefix.length),
    content: entry.content,
  }));
}

export function createZipBuffer(
  entries: ReadonlyArray<ZipFileEntry>,
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const safePath = normalizeSafeZipEntryPath(entry.path);
    if (!safePath) {
      continue;
    }

    const nameBuf = Buffer.from(safePath, "utf8");
    const checksum = crc32(entry.content);
    const deflated = zlib.deflateRawSync(entry.content);
    const useDeflate = deflated.length < entry.content.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : entry.content;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(LOCAL_FILE_HEADER_SIG, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date (2022-01-01)
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(CENTRAL_DIR_HEADER_SIG, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(entry.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(centralParts.length / 2, 8);
  eocd.writeUInt16LE(centralParts.length / 2, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}
