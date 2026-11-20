/** "#rrggbb" to [r, g, b] */
export function hexToRgb(hex: string): number[] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * Adds colours to a palette that was built from fewer than 256: quantize merges colours by how many pixels have
 * them, so the few pixels of a small cursor would be folded into the page colour next to them.
 */
export function withReservedColors(palette: number[][], hexColors: string[]): number[][] {
  return [...palette, ...hexColors.map(hexToRgb)];
}

const COLOR_COUNT = 1 << 24;
const UNMAPPED = -1;

/**
 * Maps every pixel to the nearest palette colour, comparing full 8-bit colours.
 * gifenc's applyPalette matches by a 16-bit (565) key, which merges close colours: the anti-aliased edge of
 * small text then snaps to the wrong entry and looks smeared. One lookup table is reused across frames.
 */
export function createPaletteMapper() {
  const lookup = new Int16Array(COLOR_COUNT);

  return (rgba: Uint8ClampedArray, palette: number[][]): Uint8Array => {
    lookup.fill(UNMAPPED);
    const pixelCount = rgba.length / 4;
    const indexes = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      const offset = i * 4;
      const r = rgba[offset];
      const g = rgba[offset + 1];
      const b = rgba[offset + 2];
      const key = (r << 16) | (g << 8) | b;
      let index = lookup[key];
      if (index === UNMAPPED) {
        index = nearestIndex(r, g, b, palette);
        lookup[key] = index;
      }
      indexes[i] = index;
    }
    return indexes;
  };
}

function nearestIndex(r: number, g: number, b: number, palette: number[][]): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const [pr, pg, pb] = palette[i];
    const distance = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2;
    if (distance < bestDistance) {
      if (distance === 0) return i;
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}
