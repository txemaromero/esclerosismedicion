import { jpegImageSchema, seededRng } from '@esclerosismedicion/shared';
import { PLACEHOLDER_BVMT_FIGURES } from '@esclerosismedicion/shared/testing';
import { describe, expect, it } from 'vitest';
import { bvmtSeedImages } from '../src/scripts/lib/bvmt-drawings.js';
import { encodeGreyscaleJpeg } from '../src/scripts/lib/jpeg.js';

/** Markers of a JPEG up to its scan, the size of its frame and the entropy-coded data. */
function readJpeg(jpeg: Buffer) {
  expect([jpeg[0], jpeg[1]]).toEqual([0xff, 0xd8]);
  expect([jpeg.at(-2), jpeg.at(-1)]).toEqual([0xff, 0xd9]);
  const markers: number[] = [];
  const frame = { width: 0, height: 0, components: 0 };
  let offset = 2;
  for (;;) {
    expect(jpeg[offset]).toBe(0xff);
    const marker = jpeg[offset + 1]!;
    const length = jpeg.readUInt16BE(offset + 2);
    markers.push(marker);
    if (marker === 0xc0) {
      frame.height = jpeg.readUInt16BE(offset + 5);
      frame.width = jpeg.readUInt16BE(offset + 7);
      frame.components = jpeg[offset + 9]!;
    }
    offset += 2 + length;
    if (marker === 0xda) break;
  }
  return { markers, ...frame, scan: jpeg.subarray(offset, -2) };
}

const CORRECTION = { correct: 3, correct_badPlaced: 1, similar_correctPlaced: 1, errors: 1 };

describe('encodeGreyscaleJpeg', () => {
  it('writes a baseline greyscale JPEG of the given size', () => {
    const pixels = Uint8Array.from({ length: 24 * 16 }, (_, i) => (i * 7) % 256);
    const info = readJpeg(encodeGreyscaleJpeg(pixels, 24, 16));
    expect(info.markers).toEqual([0xe0, 0xdb, 0xc0, 0xc4, 0xda]);
    expect(info).toMatchObject({ width: 24, height: 16, components: 1 });
    // Every 0xFF byte in the scan is followed by a stuffed 0x00.
    for (let i = 0; i < info.scan.length; i++) {
      if (info.scan[i] === 0xff) expect(info.scan[i + 1]).toBe(0);
    }
  });

  it('accepts sizes that are not a multiple of 8', () => {
    const info = readJpeg(encodeGreyscaleJpeg(new Uint8Array(13 * 5).fill(90), 13, 5));
    expect(info).toMatchObject({ width: 13, height: 5 });
  });

  it('compresses flat areas and is deterministic', () => {
    const white = encodeGreyscaleJpeg(new Uint8Array(64 * 64).fill(255), 64, 64);
    const noise = Uint8Array.from({ length: 64 * 64 }, (_, i) => (i * 7919) % 256);
    expect(white.length).toBeLessThan(1000);
    expect(encodeGreyscaleJpeg(noise, 64, 64).length).toBeGreaterThan(white.length * 2);
    expect(encodeGreyscaleJpeg(noise, 64, 64)).toEqual(encodeGreyscaleJpeg(noise, 64, 64));
  });

  it('rejects pixels of another size and qualities out of range', () => {
    expect(() => encodeGreyscaleJpeg(new Uint8Array(10), 4, 4)).toThrow(RangeError);
    expect(() => encodeGreyscaleJpeg(new Uint8Array(16), 4, 4, 0)).toThrow(RangeError);
  });
});

describe('bvmtSeedImages', () => {
  it('draws the grid and the drawings as JPEGs that the API accepts', () => {
    const images = bvmtSeedImages(PLACEHOLDER_BVMT_FIGURES, CORRECTION, seededRng(1));
    for (const jpeg of [images.grid, images.drawing]) {
      expect(readJpeg(jpeg)).toMatchObject({ width: 600, height: 720, components: 1 });
      const image = { contentType: 'image/jpeg', data: jpeg.toString('base64') };
      expect(jpegImageSchema.safeParse(image).success).toBe(true);
    }
  });

  it('draws the grid from the figure order and the drawings from the correction', () => {
    const ids = PLACEHOLDER_BVMT_FIGURES;
    const first = bvmtSeedImages(ids, CORRECTION, seededRng(1));
    expect(bvmtSeedImages(ids, CORRECTION, seededRng(1))).toEqual(first);

    const allWrong = { correct: 0, correct_badPlaced: 0, similar_correctPlaced: 0, errors: 6 };
    const other = bvmtSeedImages(ids, allWrong, seededRng(1));
    expect(other.grid).toEqual(first.grid);
    expect(other.drawing).not.toEqual(first.drawing);

    const reversed = bvmtSeedImages([...ids].reverse(), CORRECTION, seededRng(1));
    expect(reversed.grid).not.toEqual(first.grid);
  });

  it('rejects a figure it does not know', () => {
    expect(() => bvmtSeedImages(['bvmt-99'], CORRECTION, seededRng(1))).toThrow(/bvmt-99/);
  });
});
