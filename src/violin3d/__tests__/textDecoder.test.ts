import { describe, expect, it } from 'vitest';
import { decodeUtf8 } from '../textDecoder';

const native = new TextDecoder('utf-8');
const bytes = (...b: number[]) => new Uint8Array(b);
const utf8 = (s: string) => new TextEncoder().encode(s);

describe('decodeUtf8', () => {
  it('reads the glTF header magic', () => {
    expect(decodeUtf8(bytes(0x67, 0x6c, 0x54, 0x46))).toBe('glTF');
  });

  it('matches TextDecoder on valid text in every script the app uses', () => {
    const text = 'Sa Ri₂ Ga₃ · स रि ग · ಸ ರಿ ಗ · ச ரி க · స రి గ · സ രി ഗ · 🎻 {"asset":{"version":"2.0"}}';
    expect(decodeUtf8(utf8(text))).toBe(text);
  });

  it('decodes long input in pieces', () => {
    const text = 'नाद'.repeat(5000);
    expect(decodeUtf8(utf8(text))).toBe(text);
  });

  it('drops a byte-order mark', () => {
    expect(decodeUtf8(bytes(0xef, 0xbb, 0xbf, 0x7b, 0x7d))).toBe('{}');
  });

  it('replaces malformed sequences as TextDecoder does', () => {
    const cases = [
      bytes(0x80), // lone continuation byte
      bytes(0xc3), // truncated at the end
      bytes(0xe2, 0x82, 0x41), // truncated, then ASCII
      bytes(0xc0, 0xaf), // overlong
      bytes(0xe0, 0x80, 0xaf), // overlong
      bytes(0xed, 0xa0, 0x80), // surrogate
      bytes(0xf4, 0x90, 0x80, 0x80), // above U+10FFFF
      bytes(0xff, 0x41),
    ];
    for (const c of cases) expect(decodeUtf8(c)).toBe(native.decode(c));
  });
});
