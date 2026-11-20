/** Minimal types for the parts of gifenc (no bundled typings) that the composer uses */
declare module "gifenc" {
  export type GifPalette = number[][];
  export type GifPaletteFormat = "rgb565" | "rgb444" | "rgba4444";

  export interface GifEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: { palette?: GifPalette; delay?: number; repeat?: number },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  }

  export function GIFEncoder(): GifEncoderInstance;
  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: { format?: GifPaletteFormat },
  ): GifPalette;
  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: GifPalette,
    format?: GifPaletteFormat,
  ): Uint8Array;
}
