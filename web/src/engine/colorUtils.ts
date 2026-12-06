export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

export function samplePalette3(
  palette: [RGB, RGB, RGB],
  t: number
): RGB {
  const k = Math.max(0, Math.min(1, t));
  if (k <= 0.5) {
    return lerpRgb(palette[0], palette[1], k * 2);
  }
  return lerpRgb(palette[1], palette[2], (k - 0.5) * 2);
}

export function scaleRgb([r, g, b]: RGB, factor: number): RGB {
  return [
    Math.max(0, Math.min(255, r * factor)),
    Math.max(0, Math.min(255, g * factor)),
    Math.max(0, Math.min(255, b * factor)),
  ];
}

/**
 * Extract a vibrant 3-stop palette from an image URL (e.g. Spotify album cover)
 * using an offscreen 32x32 canvas and bucketed luminance/saturation selection.
 */
export async function extractPaletteFromImage(
  imageUrl: string
): Promise<{ palette: [string, string, string]; pixels64: Uint8ClampedArray } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;

      // Pick dark base, vivid mid, and bright highlight colors
      let darkest: RGB = [15, 20, 40];
      let minLum = 999;
      let mostVibrant: RGB = [236, 72, 153];
      let maxSat = -1;
      let brightest: RGB = [253, 224, 71];
      let maxLumSat = -1;

      for (let i = 0; i < data.length; i += 16) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = max === 0 ? 0 : (max - min) / max;

        if (lum < minLum && lum > 10) {
          minLum = lum;
          darkest = [r, g, b];
        }
        const vibScore = sat * 1.4 + (lum > 45 && lum < 220 ? 0.5 : 0);
        if (vibScore > maxSat) {
          maxSat = vibScore;
          mostVibrant = [r, g, b];
        }
        const hiScore = lum / 255 + sat * 0.8;
        if (hiScore > maxLumSat && lum > 130) {
          maxLumSat = hiScore;
          brightest = [r, g, b];
        }
      }

      resolve({
        palette: [rgbToHex(darkest), rgbToHex(mostVibrant), rgbToHex(brightest)],
        pixels64: data,
      });
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
