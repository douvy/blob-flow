import {
  MIN_CONTRAST,
  SAMPLE_SIZE,
  SURFACE_RGB,
  contrastRatio,
  dominantColor,
  ensureContrast,
  extractBrandColor,
  hslToRgb,
  rgbToHsl,
} from './iconColor.mjs';

/** Raw RGBA buffer painted by a per-pixel function of the pixel index. */
function paint(colorAt) {
  const pixels = Buffer.alloc(SAMPLE_SIZE * SAMPLE_SIZE * 4);
  for (let index = 0; index < SAMPLE_SIZE * SAMPLE_SIZE; index++) {
    const [r, g, b, a] = colorAt(index);
    pixels.set([r, g, b, a], index * 4);
  }
  return pixels;
}

function svg(body) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">${body}</svg>`
  );
}

describe('rgbToHsl / hslToRgb', () => {
  it('round-trips a saturated color', () => {
    const color = { r: 0, g: 82, b: 255 };
    expect(hslToRgb(rgbToHsl(color))).toEqual(color);
  });
});

describe('dominantColor', () => {
  it('returns the single color of a solid logo', () => {
    expect(dominantColor(paint(() => [0, 82, 255, 255]))).toEqual({ r: 0, g: 82, b: 255 });
  });

  it('ignores white and black pixels, which carry no hue', () => {
    // Mostly white with a red quarter: the brand is red, not white.
    const pixels = paint((index) =>
      index % 4 === 0 ? [255, 4, 32, 255] : index % 4 === 1 ? [0, 0, 0, 255] : [255, 255, 255, 255]
    );
    expect(dominantColor(pixels)).toEqual({ r: 255, g: 4, b: 32 });
  });

  it('ignores transparent pixels', () => {
    const pixels = paint((index) => (index % 2 === 0 ? [40, 200, 90, 255] : [255, 0, 0, 0]));
    expect(dominantColor(pixels)).toEqual({ r: 40, g: 200, b: 90 });
  });

  it('picks the hue with the most pixels', () => {
    const pixels = paint((index) => (index % 3 === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    expect(dominantColor(pixels)).toEqual({ r: 0, g: 0, b: 255 });
  });

  it('returns null for a monochrome logo', () => {
    const pixels = paint((index) => (index % 2 === 0 ? [0, 0, 0, 255] : [240, 240, 240, 255]));
    expect(dominantColor(pixels)).toBeNull();
  });

  it('returns null for fully transparent artwork', () => {
    expect(dominantColor(paint(() => [0, 0, 0, 0]))).toBeNull();
  });
});

describe('ensureContrast', () => {
  it('keeps a color that already reads on the surface', () => {
    const color = { r: 255, g: 4, b: 32 };
    expect(ensureContrast(color)).toEqual(color);
  });

  it('lightens a dark brand color until it reads, keeping its hue', () => {
    const navy = { r: 10, g: 20, b: 90 };
    const lifted = ensureContrast(navy);
    expect(contrastRatio(lifted, SURFACE_RGB)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    expect(Math.abs(rgbToHsl(lifted).h - rgbToHsl(navy).h)).toBeLessThan(3);
  });
});

describe('extractBrandColor', () => {
  it('reads the brand color out of an SVG logo', async () => {
    await expect(
      extractBrandColor(svg('<rect width="48" height="48" fill="#0052ff"/>'))
    ).resolves.toBe('#0052ff');
  });

  it('returns null for a black and white logo', async () => {
    await expect(
      extractBrandColor(
        svg('<rect width="48" height="48" fill="#000"/><circle cx="24" cy="24" r="12" fill="#fff"/>')
      )
    ).resolves.toBeNull();
  });

  it('rejects bytes it cannot rasterize', async () => {
    await expect(extractBrandColor(Buffer.from('not an image'), 'broken.svg')).rejects.toThrow(
      /broken\.svg/
    );
  });
});
