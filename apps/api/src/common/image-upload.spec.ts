import { describe, expect, it } from 'vitest';
import { matchesImageSignature } from './image-upload.js';

describe('matchesImageSignature', () => {
  it('recognizes PNG, JPEG, and WebP signatures', () => {
    expect(
      matchesImageSignature(
        'image/png',
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe(true);
    expect(
      matchesImageSignature('image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff])),
    ).toBe(true);
    expect(
      matchesImageSignature(
        'image/webp',
        Uint8Array.from([
          0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42,
          0x50,
        ]),
      ),
    ).toBe(true);
  });

  it('rejects mismatched and incomplete image signatures', () => {
    expect(
      matchesImageSignature('image/png', Uint8Array.from([0xff, 0xd8, 0xff])),
    ).toBe(false);
    expect(matchesImageSignature('image/webp', new Uint8Array(8))).toBe(false);
  });
});
