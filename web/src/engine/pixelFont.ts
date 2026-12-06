import { RGB } from './colorUtils';
import { TextFontStyle } from '../types/lightbox';

// Crisp 3x5 bitmap font (each char is 5 rows of 3-bit patterns)
const FONT_3X5: Record<string, number[]> = {
  '0': [0b111, 0b101, 0b101, 0b101, 0b111],
  '1': [0b010, 0b110, 0b010, 0b010, 0b111],
  '2': [0b111, 0b001, 0b111, 0b100, 0b111],
  '3': [0b111, 0b001, 0b111, 0b001, 0b111],
  '4': [0b101, 0b101, 0b111, 0b001, 0b001],
  '5': [0b111, 0b100, 0b111, 0b001, 0b111],
  '6': [0b111, 0b100, 0b111, 0b101, 0b111],
  '7': [0b111, 0b001, 0b010, 0b010, 0b010],
  '8': [0b111, 0b101, 0b111, 0b101, 0b111],
  '9': [0b111, 0b101, 0b111, 0b001, 0b111],
  A: [0b010, 0b101, 0b111, 0b101, 0b101],
  B: [0b110, 0b101, 0b110, 0b101, 0b110],
  C: [0b011, 0b100, 0b100, 0b100, 0b011],
  D: [0b110, 0b101, 0b101, 0b101, 0b110],
  E: [0b111, 0b100, 0b110, 0b100, 0b111],
  F: [0b111, 0b100, 0b110, 0b100, 0b100],
  G: [0b011, 0b100, 0b101, 0b101, 0b011],
  H: [0b101, 0b101, 0b111, 0b101, 0b101],
  I: [0b111, 0b010, 0b010, 0b010, 0b111],
  J: [0b001, 0b001, 0b001, 0b101, 0b111],
  K: [0b101, 0b101, 0b110, 0b101, 0b101],
  L: [0b100, 0b100, 0b100, 0b100, 0b111],
  M: [0b101, 0b111, 0b111, 0b101, 0b101],
  N: [0b110, 0b101, 0b101, 0b101, 0b101],
  O: [0b111, 0b101, 0b101, 0b101, 0b111],
  P: [0b111, 0b101, 0b111, 0b100, 0b100],
  Q: [0b111, 0b101, 0b101, 0b111, 0b001],
  R: [0b110, 0b101, 0b110, 0b101, 0b101],
  S: [0b011, 0b100, 0b010, 0b001, 0b110],
  T: [0b111, 0b010, 0b010, 0b010, 0b010],
  U: [0b101, 0b101, 0b101, 0b101, 0b111],
  V: [0b101, 0b101, 0b101, 0b101, 0b010],
  W: [0b101, 0b101, 0b111, 0b111, 0b101],
  X: [0b101, 0b101, 0b010, 0b101, 0b101],
  Y: [0b101, 0b101, 0b010, 0b010, 0b010],
  Z: [0b111, 0b001, 0b010, 0b100, 0b111],
  ':': [0b000, 0b010, 0b000, 0b010, 0b000],
  '-': [0b000, 0b000, 0b111, 0b000, 0b000],
  '.': [0b000, 0b000, 0b000, 0b000, 0b010],
  ',': [0b000, 0b000, 0b000, 0b010, 0b100],
  '!': [0b010, 0b010, 0b010, 0b000, 0b010],
  '?': [0b110, 0b001, 0b010, 0b000, 0b010],
  '+': [0b000, 0b010, 0b111, 0b010, 0b000],
  '/': [0b001, 0b001, 0b010, 0b100, 0b100],
  '&': [0b010, 0b101, 0b010, 0b101, 0b011],
  "'": [0b010, 0b010, 0b000, 0b000, 0b000],
  '°': [0b010, 0b101, 0b010, 0b000, 0b000],
  '%': [0b101, 0b001, 0b010, 0b100, 0b101],
  '♥': [0b101, 0b111, 0b111, 0b010, 0b000],
  ' ': [0b000, 0b000, 0b000, 0b000, 0b000],
};

// Full 5x7 crisp bitmap font (digits, A-Z, punctuation) for clocks & custom message signs
const FONT_5X7: Record<string, number[]> = {
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b01110, 0b10001, 0b00001, 0b00110, 0b00001, 0b10001, 0b01110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  A: [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  B: [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
  C: [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
  D: [0b11100, 0b10010, 0b10001, 0b10001, 0b10001, 0b10010, 0b11100],
  E: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
  F: [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
  G: [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
  H: [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
  I: [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  J: [0b00111, 0b00010, 0b00010, 0b00010, 0b10010, 0b10010, 0b01100],
  K: [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
  L: [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
  M: [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
  N: [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
  O: [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  P: [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
  Q: [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
  R: [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
  T: [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
  U: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
  V: [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
  W: [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  Y: [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
  Z: [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
  '!': [0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00000, 0b00100],
  '?': [0b01110, 0b10001, 0b00010, 0b00100, 0b00100, 0b00000, 0b00100],
  '.': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b01100, 0b01100],
  ',': [0b00000, 0b00000, 0b00000, 0b00000, 0b00100, 0b00100, 0b01000],
  ':': [0b00000, 0b00100, 0b00100, 0b00000, 0b00100, 0b00100, 0b00000],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  '+': [0b00000, 0b00100, 0b00100, 0b11111, 0b00100, 0b00100, 0b00000],
  '/': [0b00001, 0b00010, 0b00100, 0b00100, 0b01000, 0b10000, 0b00000],
  '&': [0b01100, 0b10010, 0b10100, 0b01000, 0b10101, 0b10010, 0b01101],
  "'": [0b00100, 0b00100, 0b01000, 0b00000, 0b00000, 0b00000, 0b00000],
  '♥': [0b00000, 0b01010, 0b11111, 0b11111, 0b01110, 0b00100, 0b00000],
  ' ': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000],
};

export function setPixel(
  buf: Uint8ClampedArray,
  x: number,
  y: number,
  rgb: RGB,
  alpha = 1
) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || ix >= 64 || iy < 0 || iy >= 64) return;
  const idx = (iy * 64 + ix) * 3;
  if (alpha >= 0.999) {
    buf[idx] = rgb[0];
    buf[idx + 1] = rgb[1];
    buf[idx + 2] = rgb[2];
  } else {
    const inv = 1 - alpha;
    buf[idx] = buf[idx] * inv + rgb[0] * alpha;
    buf[idx + 1] = buf[idx + 1] * inv + rgb[1] * alpha;
    buf[idx + 2] = buf[idx + 2] * inv + rgb[2] * alpha;
  }
}

export function drawText3x5(
  buf: Uint8ClampedArray,
  text: string,
  x: number,
  y: number,
  color: RGB,
  shadow = false
) {
  const upper = text.toUpperCase();
  let cursor = x;
  for (let i = 0; i < upper.length; i++) {
    const glyph = FONT_3X5[upper[i]] ?? FONT_3X5[' '];
    for (let row = 0; row < 5; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 3; col++) {
        if ((bits >> (2 - col)) & 1) {
          if (shadow) {
            setPixel(buf, cursor + col + 1, y + row + 1, [0, 0, 0], 0.7);
          }
          setPixel(buf, cursor + col, y + row, color);
        }
      }
    }
    cursor += 4;
  }
}

export function drawText5x7(
  buf: Uint8ClampedArray,
  text: string,
  x: number,
  y: number,
  color: RGB,
  scale = 1,
  shadow = true
) {
  const upper = text.toUpperCase();
  let cursor = x;
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    const charWidth = ch === ':' ? 3 : 5;
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row];
      for (let col = 0; col < 5; col++) {
        if ((bits >> (4 - col)) & 1) {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const px = cursor + (ch === ':' ? col - 1 : col) * scale + sx;
              const py = y + row * scale + sy;
              if (shadow) {
                setPixel(buf, px + 1, py + 1, [0, 0, 0], 0.65);
              }
              setPixel(buf, px, py, color);
            }
          }
        }
      }
    }
    cursor += (charWidth + 1) * scale;
  }
}

export function getStyledFontMetrics(font: TextFontStyle, size: 1 | 2 | 3) {
  if (font === 'compact_3x5') {
    return { charAdvance: 4 * size, glyphH: 5 * size, lineAdvance: 6 * size + 1 };
  }
  const extraBold = font === 'bold_block' ? 1 : 0;
  return {
    charAdvance: (6 + extraBold) * size,
    glyphH: 7 * size,
    lineAdvance: 8 * size + 2,
  };
}

export function measureStyledTextWidth(
  text: string,
  font: TextFontStyle,
  size: 1 | 2 | 3
): number {
  if (!text) return 0;
  const { charAdvance } = getStyledFontMetrics(font, size);
  return Math.max(0, text.length * charAdvance - size);
}

/**
 * Rich stylized text renderer supporting 4 bitmap font styles, scale 1x-3x,
 * drop shadows, and dynamic per-pixel coloring (solid, palette gradient, rainbow).
 */
export function drawStyledText(
  buf: Uint8ClampedArray,
  text: string,
  x: number,
  y: number,
  font: TextFontStyle,
  size: 1 | 2 | 3,
  colorAt: (px: number, py: number, charIdx: number) => RGB
) {
  const upper = text.toUpperCase();
  const isCompact = font === 'compact_3x5';
  const rows = isCompact ? 5 : 7;
  const cols = isCompact ? 3 : 5;
  const { charAdvance } = getStyledFontMetrics(font, size);

  let cursor = x;
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = isCompact
      ? FONT_3X5[ch] ?? FONT_3X5[' ']
      : FONT_5X7[ch] ?? FONT_5X7[' '];

    for (let row = 0; row < rows; row++) {
      let bits = glyph[row];

      // Subtle retro serif flourishes on top & bottom strokes for retro_serif
      if (font === 'retro_serif' && (row === 0 || row === rows - 1) && bits !== 0) {
        bits = bits | ((bits << 1) & 0b11111);
      }

      for (let col = 0; col < cols; col++) {
        if ((bits >> (cols - 1 - col)) & 1) {
          const strokeCols = font === 'bold_block' ? 2 : 1;
          for (let b = 0; b < strokeCols; b++) {
            for (let sy = 0; sy < size; sy++) {
              for (let sx = 0; sx < size; sx++) {
                const px = Math.round(cursor + (col + b) * size + sx);
                const py = Math.round(y + row * size + sy);
                setPixel(buf, px + 1, py + 1, [0, 0, 0], 0.65);
                setPixel(buf, px, py, colorAt(px, py, i));
              }
            }
          }
        }
      }
    }

    cursor += charAdvance;
  }
}

export function drawFilledCircle(
  buf: Uint8ClampedArray,
  cx: number,
  cy: number,
  radius: number,
  color: RGB,
  alpha = 1
) {
  const r2 = radius * radius;
  for (let dy = -Math.ceil(radius); dy <= Math.ceil(radius); dy++) {
    for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx++) {
      if (dx * dx + dy * dy <= r2) {
        setPixel(buf, cx + dx, cy + dy, color, alpha);
      }
    }
  }
}
