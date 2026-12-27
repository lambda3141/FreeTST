export interface ZipInputFile {
  name: string;
  data: Uint8Array | string;
  date?: Date;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

const textEncoder = new TextEncoder();

/**
 * Computes standard IEEE 802.3 CRC-32 checksum for a byte array.
 */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function normalizeZipPath(name: string): string {
  return name.replace(/\\/g, '/').replace(/^\/+/, '');
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  dataBytes: Uint8Array;
  crc: number;
  dosTime: number;
  dosDate: number;
  localHeaderOffset: number;
}

const UTF8_FLAG = 0x0800;
const ZIP_VERSION = 20; // 2.0
const STORE_METHOD = 0;

/**
 * Builds a valid ZIP archive using Store (method 0), IEEE CRC-32, and UTF-8 filename flag (bit 11).
 * Compatible with Microsoft Word (.docx), LibreOffice, Windows Explorer, and standard unzip tools.
 */
export function createZipArchive(files: ZipInputFile[]): Uint8Array {
  const now = new Date();
  const entries: PreparedEntry[] = [];

  let localDataTotalSize = 0;
  let centralDirTotalSize = 0;

  for (const file of files) {
    const normalizedName = normalizeZipPath(file.name);
    const nameBytes = textEncoder.encode(normalizedName);
    const dataBytes =
      typeof file.data === 'string' ? textEncoder.encode(file.data) : file.data;
    const checksum = crc32(dataBytes);
    const { dosTime, dosDate } = toDosTimeDate(file.date ?? now);

    const localHeaderOffset = localDataTotalSize;
    localDataTotalSize += 30 + nameBytes.length + dataBytes.length;
    centralDirTotalSize += 46 + nameBytes.length;

    entries.push({
      nameBytes,
      dataBytes,
      crc: checksum,
      dosTime,
      dosDate,
      localHeaderOffset,
    });
  }

  const eocdSize = 22;
  const totalSize = localDataTotalSize + centralDirTotalSize + eocdSize;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer);

  let offset = 0;

  // 1. Write local file headers + file data
  for (const entry of entries) {
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, ZIP_VERSION, true); // Version needed to extract
    view.setUint16(offset + 6, UTF8_FLAG, true); // General purpose bit flag (UTF-8)
    view.setUint16(offset + 8, STORE_METHOD, true); // Compression method (0 = Store)
    view.setUint16(offset + 10, entry.dosTime, true); // Last mod file time
    view.setUint16(offset + 12, entry.dosDate, true); // Last mod file date
    view.setUint32(offset + 14, entry.crc, true); // CRC-32
    view.setUint32(offset + 18, entry.dataBytes.length, true); // Compressed size
    view.setUint32(offset + 22, entry.dataBytes.length, true); // Uncompressed size
    view.setUint16(offset + 26, entry.nameBytes.length, true); // File name length
    view.setUint16(offset + 28, 0, true); // Extra field length
    offset += 30;

    output.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;

    output.set(entry.dataBytes, offset);
    offset += entry.dataBytes.length;
  }

  const centralDirOffset = offset;

  // 2. Write central directory file headers
  for (const entry of entries) {
    view.setUint32(offset, 0x02014b50, true); // Central file header signature
    view.setUint16(offset + 4, ZIP_VERSION, true); // Version made by
    view.setUint16(offset + 6, ZIP_VERSION, true); // Version needed to extract
    view.setUint16(offset + 8, UTF8_FLAG, true); // General purpose bit flag (UTF-8)
    view.setUint16(offset + 10, STORE_METHOD, true); // Compression method (0 = Store)
    view.setUint16(offset + 12, entry.dosTime, true); // Last mod file time
    view.setUint16(offset + 14, entry.dosDate, true); // Last mod file date
    view.setUint32(offset + 16, entry.crc, true); // CRC-32
    view.setUint32(offset + 20, entry.dataBytes.length, true); // Compressed size
    view.setUint32(offset + 24, entry.dataBytes.length, true); // Uncompressed size
    view.setUint16(offset + 28, entry.nameBytes.length, true); // File name length
    view.setUint16(offset + 30, 0, true); // Extra field length
    view.setUint16(offset + 32, 0, true); // File comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal file attributes
    view.setUint32(offset + 38, 0, true); // External file attributes
    view.setUint32(offset + 42, entry.localHeaderOffset, true); // Relative offset of local header
    offset += 46;

    output.set(entry.nameBytes, offset);
    offset += entry.nameBytes.length;
  }

  // 3. Write End of Central Directory (EOCD) record
  view.setUint32(offset, 0x06054b50, true); // End of central dir signature
  view.setUint16(offset + 4, 0, true); // Number of this disk
  view.setUint16(offset + 6, 0, true); // Disk where central directory starts
  view.setUint16(offset + 8, entries.length, true); // Entries on this disk
  view.setUint16(offset + 10, entries.length, true); // Total entries
  view.setUint32(offset + 12, centralDirTotalSize, true); // Size of central directory
  view.setUint32(offset + 16, centralDirOffset, true); // Offset of start of central directory
  view.setUint16(offset + 20, 0, true); // ZIP file comment length

  return output;
}
