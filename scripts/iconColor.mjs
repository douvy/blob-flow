/**
 * Picks an entity's brand color out of its logo, so sync-entity-icons.mjs can
 * bake it into the generated map. Charts that stack many networks (the blob
 * stream, the spend share bar) color each one by its brand instead of
 * cycling a six-hue palette that cannot keep twenty networks apart.
 *
 * The answer is the logo's dominant saturated hue: near-white, near-black and
 * gray pixels are outlines, glyph knockouts and backgrounds rather than the
 * brand, so they do not vote. A logo with too little color to call (a white
 * wordmark, a black disc) gets no color, and the app falls back to its
 * palette. The chosen color is then lightened until it reads on the chart
 * surface, because a brand navy that matches the logo but vanishes on
 * #14161a helps nobody.
 */
import sharp from 'sharp';

/** Edge of the square the artwork is rasterized into before sampling. */
export const SAMPLE_SIZE = 48;

/** The chart card surface the colors are drawn on. */
export const SURFACE_RGB = { r: 0x14, g: 0x16, b: 0x1a };

/** Minimum WCAG contrast against the surface: the 3:1 bar for graphics. */
export const MIN_CONTRAST = 3;

/** Pixels below this alpha are see-through, not artwork. */
const OPAQUE_ALPHA_MIN = 0.5;

/** HSL saturation below this is gray: it carries no brand hue. */
const SATURATION_MIN = 0.25;

/** HSL lightness outside this band is too close to black or white to judge hue. */
const LIGHTNESS_MIN = 0.1;
const LIGHTNESS_MAX = 0.92;

/** Share of painted pixels that must be colorful for the logo to have a brand color. */
const COLORFUL_FRACTION_MIN = 0.08;

/** Hue histogram resolution, in degrees per bin. */
const HUE_BIN_DEGREES = 15;

/** SVGs carry no pixel size; rasterize them well above SAMPLE_SIZE. */
const SVG_DENSITY = 384;

export function rgbToHsl({ r, g, b }) {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l: lightness };

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return { h: hue, s: saturation, l: lightness };
}

export function hslToRgb({ h, s, l }) {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;
  const [red, green, blue] =
    h < 60 ? [chroma, x, 0]
      : h < 120 ? [x, chroma, 0]
        : h < 180 ? [0, chroma, x]
          : h < 240 ? [0, x, chroma]
            : h < 300 ? [x, 0, chroma]
              : [chroma, 0, x];
  return {
    r: Math.round((red + m) * 255),
    g: Math.round((green + m) * 255),
    b: Math.round((blue + m) * 255),
  };
}

function channelLuminance(value) {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function toHex({ r, g, b }) {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Raise a color's lightness, keeping its hue and saturation, until it clears
 * MIN_CONTRAST against the surface. Colors that already clear it are kept
 * exactly, so a brand's own value survives whenever it is legible.
 */
export function ensureContrast(rgb, surface = SURFACE_RGB) {
  if (contrastRatio(rgb, surface) >= MIN_CONTRAST) return rgb;
  const hsl = rgbToHsl(rgb);
  for (let lightness = hsl.l; lightness <= 0.95; lightness += 0.01) {
    const candidate = hslToRgb({ ...hsl, l: lightness });
    if (contrastRatio(candidate, surface) >= MIN_CONTRAST) return candidate;
  }
  return hslToRgb({ ...hsl, l: 0.95 });
}

/**
 * Dominant brand color of a raw RGBA buffer of `size` x `size` pixels, or
 * null when the artwork has too little color to have one.
 *
 * Colorful pixels vote into a hue histogram; the winning bin and its two
 * neighbours (a gradient logo spreads across bins) are averaged in RGB. The
 * whole square is sampled, not just the badge circle: a brand that fills a
 * square tile is still that color.
 */
export function dominantColor(pixels, size = SAMPLE_SIZE) {
  const binCount = 360 / HUE_BIN_DEGREES;
  const bins = Array.from({ length: binCount }, () => ({ count: 0, r: 0, g: 0, b: 0 }));
  let painted = 0;
  let colorful = 0;

  for (let i = 0; i < size * size * 4; i += 4) {
    if (pixels[i + 3] / 255 < OPAQUE_ALPHA_MIN) continue;
    painted += 1;

    const rgb = { r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] };
    const { h, s, l } = rgbToHsl(rgb);
    if (s < SATURATION_MIN || l < LIGHTNESS_MIN || l > LIGHTNESS_MAX) continue;
    colorful += 1;

    const bin = bins[Math.floor(h / HUE_BIN_DEGREES) % binCount];
    bin.count += 1;
    bin.r += rgb.r;
    bin.g += rgb.g;
    bin.b += rgb.b;
  }

  if (painted === 0 || colorful / painted < COLORFUL_FRACTION_MIN) return null;

  let best = 0;
  for (let index = 1; index < binCount; index++) {
    if (bins[index].count > bins[best].count) best = index;
  }

  const total = { count: 0, r: 0, g: 0, b: 0 };
  for (const offset of [-1, 0, 1]) {
    const bin = bins[(best + offset + binCount) % binCount];
    total.count += bin.count;
    total.r += bin.r;
    total.g += bin.g;
    total.b += bin.b;
  }

  return {
    r: Math.round(total.r / total.count),
    g: Math.round(total.g / total.count),
    b: Math.round(total.b / total.count),
  };
}

/**
 * Rasterize an icon file and return its legible brand color as a hex string,
 * or null when the logo has no brand color to give.
 */
export async function extractBrandColor(bytes, label = 'icon') {
  let data;
  try {
    ({ data } = await sharp(bytes, { density: SVG_DENSITY })
      .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }));
  } catch (error) {
    throw new Error(`Could not rasterize ${label} to sample its color: ${error.message}`);
  }
  const color = dominantColor(data);
  return color ? toHex(ensureContrast(color)) : null;
}
