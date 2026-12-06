/**
 * three's GLTFLoader reads the violin model's header and JSON with
 * TextDecoder. Browsers have it, but the phone's JavaScript engine (Hermes)
 * may not, so this installs a UTF-8 decoder when there is none.
 */

const CHUNK = 0x1000;
const REPLACEMENT = 0xfffd;

/**
 * Decodes UTF-8 the way TextDecoder('utf-8') does, following the WHATWG
 * Encoding Standard: a leading byte-order mark is dropped and each malformed
 * sequence becomes U+FFFD.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  const units: number[] = [];
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;

  while (i < bytes.length) {
    const b = bytes[i++];
    let cp = b;
    if (b >= 0x80) {
      let need = 0;
      let lower = 0x80;
      let upper = 0xbf;
      if (b >= 0xc2 && b <= 0xdf) {
        need = 1;
        cp = b & 0x1f;
      } else if (b >= 0xe0 && b <= 0xef) {
        need = 2;
        cp = b & 0x0f;
        if (b === 0xe0) lower = 0xa0; // overlong
        if (b === 0xed) upper = 0x9f; // surrogates
      } else if (b >= 0xf0 && b <= 0xf4) {
        need = 3;
        cp = b & 0x07;
        if (b === 0xf0) lower = 0x90; // overlong
        if (b === 0xf4) upper = 0x8f; // above U+10FFFF
      } else {
        cp = REPLACEMENT;
      }
      for (; need > 0; need--) {
        const c = bytes[i];
        // A bad byte ends the sequence and is read again as the next lead byte.
        if (c === undefined || c < lower || c > upper) {
          cp = REPLACEMENT;
          break;
        }
        cp = (cp << 6) | (c & 0x3f);
        lower = 0x80;
        upper = 0xbf;
        i++;
      }
    }

    if (cp > 0xffff) {
      cp -= 0x10000;
      units.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      units.push(cp);
    }
    if (units.length >= CHUNK) {
      out += String.fromCharCode(...units);
      units.length = 0;
    }
  }
  return out + String.fromCharCode(...units);
}

class Utf8TextDecoder {
  readonly encoding = 'utf-8';
  readonly fatal = false;
  readonly ignoreBOM = false;

  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (!input) return '';
    const bytes =
      input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    return decodeUtf8(bytes);
  }
}

/** Installs the UTF-8 decoder unless the engine already has TextDecoder. */
export function installTextDecoder(): void {
  if (typeof globalThis.TextDecoder === 'undefined') {
    globalThis.TextDecoder = Utf8TextDecoder as unknown as typeof TextDecoder;
  }
}

installTextDecoder();
