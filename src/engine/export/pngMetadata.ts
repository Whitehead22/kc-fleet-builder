/**
 * Pure PNG `iTXt` / `tEXt` metadata chunk embedder and extractor (RFC 2083).
 *
 * Allows embedding UTF-8 JSON payloads (such as KanColle-Replay Simulator JSON
 * and DeckBuilder v4 JSON) directly into exported PNG fleet card images without
 * external dependencies or altering pixel data.
 */

export const PNG_META_KEY_SIMULATOR = 'kc-simulator-json';
export const PNG_META_KEY_DECKBUILDER = 'kc-deckbuilder-json';
export const PNG_META_KEY_COMMENT = 'Comment';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function computeCrc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function writeUint32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

export function isValidPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function sanitizeKeyword(keyword: string): string {
  // PNG keywords must be 1..79 printable Latin-1 bytes without NUL.
  const cleaned = keyword.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 79);
  if (!cleaned) {
    throw new Error('PNG metadata keyword must be a non-empty ASCII string.');
  }
  return cleaned;
}

function buildITXtChunk(keyword: string, text: string): Uint8Array {
  const keyBytes = textEncoder.encode(sanitizeKeyword(keyword));
  const valueBytes = textEncoder.encode(text);
  // iTXt layout:
  // keyword (N bytes) | NUL (1) | compressionFlag=0 (1) | compressionMethod=0 (1)
  // | languageTag="" | NUL (1) | translatedKeyword="" | NUL (1) | UTF-8 text (M bytes)
  const dataLength = keyBytes.length + 5 + valueBytes.length;
  const chunk = new Uint8Array(4 + 4 + dataLength + 4);

  writeUint32BE(chunk, 0, dataLength);
  // Chunk type: "iTXt"
  chunk[4] = 0x69; // i
  chunk[5] = 0x54; // T
  chunk[6] = 0x58; // X
  chunk[7] = 0x74; // t

  let pos = 8;
  chunk.set(keyBytes, pos);
  pos += keyBytes.length;
  chunk[pos++] = 0; // NUL after keyword
  chunk[pos++] = 0; // compression flag = 0 (uncompressed)
  chunk[pos++] = 0; // compression method = 0
  chunk[pos++] = 0; // NUL after empty language tag
  chunk[pos++] = 0; // NUL after empty translated keyword
  chunk.set(valueBytes, pos);

  const crc = computeCrc32(chunk, 4, 8 + dataLength);
  writeUint32BE(chunk, 8 + dataLength, crc);
  return chunk;
}

/**
 * Injects UTF-8 `iTXt` metadata chunks into a valid PNG byte buffer immediately
 * before the final `IEND` chunk, preserving all image pixel data and CRCs.
 */
export function embedPngTextChunks(
  pngBytes: Uint8Array,
  entries: Readonly<Record<string, string>>,
): Uint8Array {
  if (!isValidPngSignature(pngBytes)) {
    throw new Error('Invalid PNG header signature.');
  }

  const chunkEntries = Object.entries(entries).filter(([, value]) => value.length > 0);
  if (chunkEntries.length === 0) {
    return new Uint8Array(pngBytes);
  }

  // Locate the IEND chunk offset
  let offset = 8;
  let iendOffset = -1;
  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = String.fromCharCode(
      pngBytes[offset + 4]!,
      pngBytes[offset + 5]!,
      pngBytes[offset + 6]!,
      pngBytes[offset + 7]!,
    );
    const nextOffset = offset + 12 + length;
    if (nextOffset > pngBytes.length) {
      throw new Error(`Malformed PNG chunk "${type}" extends beyond file length.`);
    }
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset = nextOffset;
  }

  if (iendOffset < 0) {
    throw new Error('Malformed PNG: missing IEND chunk.');
  }

  const injectedChunks = chunkEntries.map(([key, value]) => buildITXtChunk(key, value));
  const injectedTotalBytes = injectedChunks.reduce((sum, c) => sum + c.length, 0);

  const output = new Uint8Array(pngBytes.length + injectedTotalBytes);
  output.set(pngBytes.subarray(0, iendOffset), 0);

  let writePos = iendOffset;
  for (const chunk of injectedChunks) {
    output.set(chunk, writePos);
    writePos += chunk.length;
  }

  output.set(pngBytes.subarray(iendOffset), writePos);
  return output;
}

/**
 * Extracts all uncompressed `iTXt` and `tEXt` metadata entries from a PNG buffer.
 */
export function extractPngTextChunks(pngBytes: Uint8Array): Record<string, string> {
  if (!isValidPngSignature(pngBytes)) {
    throw new Error('Invalid PNG header signature.');
  }

  const result: Record<string, string> = {};
  let offset = 8;

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = String.fromCharCode(
      pngBytes[offset + 4]!,
      pngBytes[offset + 5]!,
      pngBytes[offset + 6]!,
      pngBytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) {
      break;
    }

    if (type === 'iTXt') {
      const data = pngBytes.subarray(dataStart, dataEnd);
      const nul1 = data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 <= data.length) {
        const keyword = textDecoder.decode(data.subarray(0, nul1));
        const compressionFlag = data[nul1 + 1]!;
        if (compressionFlag === 0) {
          const nul2 = data.indexOf(0, nul1 + 3);
          if (nul2 >= 0) {
            const nul3 = data.indexOf(0, nul2 + 1);
            if (nul3 >= 0) {
              const text = textDecoder.decode(data.subarray(nul3 + 1));
              result[keyword] = text;
            }
          }
        }
      }
    } else if (type === 'tEXt') {
      const data = pngBytes.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0) {
        const keyword = textDecoder.decode(data.subarray(0, nul));
        const text = textDecoder.decode(data.subarray(nul + 1));
        result[keyword] = text;
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  return result;
}
