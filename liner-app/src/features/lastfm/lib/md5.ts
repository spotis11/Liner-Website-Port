// MD5 for Last.fm api_sig. The Last.fm protocol signs every request with an
// md5 hex digest of the sorted parameter string plus the shared secret, and
// Web Crypto deliberately refuses MD5 — so a small local implementation is the
// only way to sign scrobbles from the browser (the secret never leaves the
// device; only its digest travels to Last.fm).
//
// Classic RFC 1321 construction over 32-bit words; JS bitwise operators coerce
// through ToInt32/ToUint32 which gives the wrapping the algorithm needs, and
// every intermediate sum stays far below 2^53 so no precision is lost.

function binlMd5(bytes: number[]): number[] {
  // pack the UTF-8 byte array into little-endian 32-bit words first — the
  // padding/length arithmetic below works on words, not bytes
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    words[i >> 2] = (words[i >> 2] ?? 0) | (bytes[i] << ((i % 4) * 8));
  }
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] = (words[bitLen >> 5] ?? 0) | (0x80 << (bitLen % 32));
  const paddedLen = (((bitLen + 64) >>> 9) << 4) + 14;
  words[paddedLen] = bitLen;
  // fill through the end of the last 16-word block — the length word only
  // covers word 14, and a sparse word 15 would turn the sum into NaN
  for (let i = 0; i <= paddedLen + 1; i++) words[i] = words[i] ?? 0;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = K_TABLE;

  let a = 1732584193;
  let b = -271733879;
  let c = -1732584194;
  let d = 271733878;

  for (let block = 0; block <= paddedLen; block += 16) {
    const olda = a;
    const oldb = b;
    const oldc = c;
    const oldd = d;
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const tmp = d;
      d = c;
      c = b;
      const sum = a + f + K[i] + (words[block + g] ?? 0);
      b = (b + ((sum << S[i]) | (sum >>> (32 - S[i])))) | 0;
      a = tmp;
    }
    a = (a + olda) | 0;
    b = (b + oldb) | 0;
    c = (c + oldc) | 0;
    d = (d + oldd) | 0;
  }
  return [a, b, c, d];
}

const K_TABLE = (() => {
  const table = new Array<number>(64);
  for (let i = 0; i < 64; i++) {
    table[i] = (Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296)) | 0;
  }
  return table;
})();

function utf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

export function md5(input: string): string {
  const words = binlMd5(utf8Bytes(input));
  let hex = "";
  for (const word of words) {
    for (let shift = 0; shift < 32; shift += 8) {
      hex += ((word >>> shift) & 0xff).toString(16).padStart(2, "0");
    }
  }
  return hex;
}
